-- Pawcket migration 0026: Community Animal Network 스키마 코어 — pawcket-care P1
-- Design: docs/02-design/features/pawcket-care.design.md §1~2
-- PRD v2.1 §7.4(발견 탭)·§9.2(길동물 모델)·§10(등록·기록)·§12.1(Sightings·위치 3단계)
--
-- 설계 원칙 3가지 (이 파일 전체를 관통한다):
--   ① 길동물은 pets가 아니다 — owner≥1 불변식(0012)·탈퇴 시 삭제(0004)·is_guardian(23곳)·
--      XP 축과 충돌하므로 별도 모델. is_caretaker()는 is_guardian()과 교차하지 않는다.
--   ② 위치는 3계층 — 정확 좌표는 animal_sighting_coords에만 존재하고 authenticated에
--      grant조차 하지 않는다. 공개면은 고정 그리드 셀 중심뿐이며 재랜덤화하지 않는다.
--   ③ posts 주체 폴리모픽을 V1에 선반영하되 기존 동작은 완전 불변 — 홈·For You·팔로잉은
--      subject_type='pet'로 명시 필터하고, V2는 이 필터를 여는 것으로 통합한다.

create extension if not exists postgis with schema extensions;

-- ============================================================
-- 위치 스냅 — 고정 그리드 (PRD §12.1: 재랜덤화 금지)
-- 셀 0.003° ≈ 위도 333m / 경도 265m(북위 37.5°) — 300~500m 대역.
-- 셀 "중심"으로 스냅한다: 원점 c/2, 간격 c의 격자에 반올림하면 포함 셀의 중심이 나온다.
-- 멱등이다(중심을 다시 스냅해도 같은 점) — 트리거가 무엇이 들어와도 격자 위로 강제한다.
-- ============================================================
create or replace function public.snap_to_cell(p_geom extensions.geometry)
returns extensions.geometry
language sql immutable
set search_path = public, extensions
as $$
  select extensions.ST_SetSRID(
           extensions.ST_SnapToGrid(p_geom, 0.0015, 0.0015, 0.003, 0.003), 4326)
$$;

revoke execute on function public.snap_to_cell(extensions.geometry) from public, anon;
grant execute on function public.snap_to_cell(extensions.geometry) to authenticated, service_role;

-- ============================================================
-- community_animals — 프로필의 주체는 동물 자체 (PRD §9.2)
-- 소유자 없음. first_discoverer_id는 "처음 기록했어요" 표시 속성이지 권한이 아니다.
-- ============================================================
create table public.community_animals (
  id                  uuid primary key default gen_random_uuid(),
  handle              extensions.citext not null unique
                        check (handle::text ~ '^[a-z0-9_.]{3,30}$'),
  name                text not null check (length(name) between 1 and 40),
  species             text not null check (species in ('dog','cat')),
  -- 길동물은 "모름"이 1급 값이다 (v1.1 §10.3 — 선택 항목 전부 모름 선택지 필수)
  sex                 text not null default 'unknown' check (sex in ('unknown','male','female')),
  -- pets와 반대로 neutered는 준공개 — TNR 귀 끝 표시는 중복 포획을 막는 공유 정보다
  neutered            text not null default 'unknown' check (neutered in ('unknown','yes','no')),
  features_text       text check (features_text is null or char_length(features_text) <= 300),
  area_label          text check (area_label is null or char_length(area_label) <= 60),
  status              text not null default 'active'
                        check (status in ('active','inactive','rescued','adopted','deceased','merged','suspended')),
  status_changed_at   timestamptz,
  first_discoverer_id uuid references auth.users(id) on delete set null,  -- 탈퇴해도 기록 보존
  merged_into_id      uuid references public.community_animals(id) on delete set null,
  is_verified         boolean not null default false,  -- 기관 확인 — service role만 (0013 is_official 패턴)
  dog_report_acknowledged_at timestamptz,              -- §10.1 지자체 신고 안내 확인 (dog 필수)
  contributor_count   int not null default 0,
  sighting_count      int not null default 0,
  last_seen_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint community_animals_merge_target check (merged_into_id is null or status = 'merged'),
  constraint community_animals_no_self_merge check (merged_into_id is null or merged_into_id <> id)
);

create index community_animals_status on public.community_animals (status, last_seen_at desc);

alter table public.community_animals enable row level security;

-- 조회는 인증 사용자 전체 (프로필 자체는 공개 자산). 변경 경로는 RPC/트리거 only —
-- INSERT·UPDATE·DELETE 정책을 두지 않는 것이 강제 수단이다 (conventions.md v2.0).
-- 조회는 community_animal_cards 뷰가 유일한 공개면이다 (Design §1.10).
-- base table을 열어두면 뷰의 suspended 마스킹(위치·area_label)이 그대로 우회된다 —
-- 적대적 검증이 재현했다. 정책은 남기되 authenticated grant를 회수해 경로를 하나로 만든다.
create policy community_animals_select on public.community_animals
  for select using (true);

revoke all on public.community_animals from authenticated;

-- ============================================================
-- 상태 머신 가드 (0001 tg_pets_status_guard 패턴)
--   active ↔ inactive(장기 미목격 휴면) / → rescued·adopted·deceased(종결)
--   → merged(중복 통합, 운영 수동) / ↔ suspended(신고 킬스위치, 운영)
-- 종결·merged·suspended는 되돌릴 수 없다 (suspended → active 운영 해제만 예외).
-- ============================================================
create or replace function public.tg_community_animals_status_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  v_is_service boolean := coalesce(
    current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role', false)
    or auth.uid() is null;
begin
  if old.status = new.status then
    return new;
  end if;

  -- merged·suspended 진입/해제는 운영(service role) 전용
  if new.status in ('merged','suspended') or old.status = 'suspended' then
    if not v_is_service then
      raise exception 'operator-managed transition: % -> %', old.status, new.status
        using errcode = 'P0001', hint = 'FORBIDDEN';
    end if;
    if new.status = 'merged' and new.merged_into_id is null then
      raise exception 'merged requires merged_into_id'
        using errcode = 'P0001', hint = 'INVALID_TRANSITION';
    end if;
    new.status_changed_at := now();
    return new;
  end if;

  if old.status in ('active','inactive')
     and new.status in ('active','inactive','rescued','adopted','deceased') then
    new.status_changed_at := now();
    return new;
  end if;

  raise exception 'invalid community animal status transition: % -> %', old.status, new.status
    using errcode = 'P0001', hint = 'INVALID_TRANSITION';
end $$;

revoke execute on function public.tg_community_animals_status_guard() from public, anon, authenticated;

create trigger community_animals_status_guard
before update of status on public.community_animals
for each row execute function public.tg_community_animals_status_guard();

-- is_verified 탈취 방지 (0013 tg_pets_protect_official 복제)
create or replace function public.tg_community_animals_protect_verified()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_verified is distinct from old.is_verified
     and current_setting('request.jwt.claims', true)::jsonb->>'role' is distinct from 'service_role'
     and auth.uid() is not null then
    raise exception 'is_verified is operator-managed' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  return new;
end $$;

revoke execute on function public.tg_community_animals_protect_verified() from public, anon, authenticated;

create trigger community_animals_protect_verified
before update of is_verified on public.community_animals
for each row execute function public.tg_community_animals_protect_verified();

-- ============================================================
-- animal_contributors — 공동 기록 주체 (PRD §10.3)
-- ============================================================
create table public.animal_contributors (
  animal_id         uuid not null references public.community_animals(id) on delete cascade,
  user_id           uuid not null references auth.users(id) on delete cascade,
  tier              text not null default 'contributor' check (tier in ('contributor','trusted')),
  first_sighting_at timestamptz not null default now(),
  sighting_count    int not null default 0,
  primary key (animal_id, user_id)
);

alter table public.animal_contributors enable row level security;

-- 계정 삭제(cascade)로 contributor가 빠질 때 카운터 드리프트 보정 (0003 tg_like_count 패턴)
create or replace function public.tg_animal_contributor_removed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update community_animals
  set contributor_count = greatest(contributor_count - 1, 0)
  where id = old.animal_id;
  return old;
end $$;

revoke execute on function public.tg_animal_contributor_removed() from public, anon, authenticated;

create trigger animal_contributors_removed
after delete on public.animal_contributors
for each row execute function public.tg_animal_contributor_removed();

-- ============================================================
-- 권한 함수 — is_guardian()과 교차하지 않는 별도 축 (설계 원칙 ①)
-- ============================================================
create or replace function public.is_caretaker(p_animal_id uuid)
returns boolean language sql stable security definer set search_path = public as
$$ select exists (
     select 1 from animal_contributors
     where animal_id = p_animal_id and user_id = auth.uid()) $$;

create or replace function public.is_trusted_contributor(p_animal_id uuid)
returns boolean language sql stable security definer set search_path = public as
$$ select exists (
     select 1 from animal_contributors
     where animal_id = p_animal_id and user_id = auth.uid() and tier = 'trusted') $$;

revoke execute on function public.is_caretaker(uuid) from public, anon;
revoke execute on function public.is_trusted_contributor(uuid) from public, anon;
grant execute on function public.is_caretaker(uuid) to authenticated, service_role;
grant execute on function public.is_trusted_contributor(uuid) to authenticated, service_role;

-- "함께 기록하는 사람 N명"은 공개지만(카드 뷰의 contributor_count), 누구인지는 서클 안에서만
create policy animal_contributors_select on public.animal_contributors
  for select using (user_id = auth.uid() or public.is_caretaker(animal_id));


-- ============================================================
-- animal_sightings — 위치의 유일한 공개 원천 (PRD §12.1: Sightings 구조)
-- "현재 위치"가 아니라 목격·급식·급수 이벤트의 축적이다. 이 테이블에 원좌표는 없다.
-- ============================================================
create table public.animal_sightings (
  id              uuid primary key default gen_random_uuid(),
  animal_id       uuid not null references public.community_animals(id) on delete cascade,
  user_id         uuid references auth.users(id) on delete set null,  -- 탈퇴 익명화·기록 보존
  kind            text not null check (kind in ('sighted','fed','watered','med','daily_post')),
  note            text check (note is null or char_length(note) <= 200),
  post_id         uuid references public.posts(id) on delete set null,
  -- 위치 없는 일상 게시물도 있다 — (0,0)을 심으면 공개면이 오염되므로 null을 허용하고
  -- 위치 집계에서 제외한다 (적대적 검증이 재현: 중복 검토 게이트가 조용히 무력화됐다)
  snapped_geom    extensions.geometry(Point, 4326),           -- ★트리거가 격자 위로 강제
  idempotency_key uuid not null unique,                        -- 오프라인 큐 멱등 (0002 패턴)
  -- 한 번의 행동("이 아이 맞아요")이 목격+밥+물 여러 행을 만든다 — 그 묶음의 id
  batch_key       uuid not null,
  created_at      timestamptz not null default now(),
  constraint animal_sightings_post_only_for_daily
    check (kind = 'daily_post' or post_id is null),
  -- 위치 없는 기록은 일상 게시물만 (목격·급식은 위치가 존재 이유다)
  constraint animal_sightings_geom_required
    check (snapped_geom is not null or kind = 'daily_post')
);

create index animal_sightings_animal on public.animal_sightings (animal_id, created_at desc);
create index animal_sightings_geom on public.animal_sightings using gist (snapped_geom);
create index animal_sightings_user on public.animal_sightings (user_id, created_at desc);
create index animal_sightings_batch on public.animal_sightings (batch_key);

alter table public.animal_sightings enable row level security;

-- 스냅 셀이라도 (기록자 × 위치 × 시각)이 한 행에 모이면 개인 이동 패턴이 재구성된다.
-- 그 결합은 공동 기록 서클(contributor) 안에서만 보이고, 공개면은 아래 두 뷰가 담당한다:
--   · community_animal_cards — 위치(집계 셀), 기록자 없음
--   · animal_care_log        — 기록자·시각, 위치 없음
create policy animal_sightings_select on public.animal_sightings
  for select using (user_id = auth.uid() or public.is_caretaker(animal_id));

-- 어떤 경로로 들어오든 저장 직전에 격자로 강제한다.
-- 스냅은 멱등이라 RPC가 이미 스냅한 값도 그대로 통과하고, 원좌표가 새어 들어와도 잘린다.
create or replace function public.tg_animal_sightings_snap()
returns trigger language plpgsql set search_path = public, extensions as $$
begin
  if new.snapped_geom is not null then
    new.snapped_geom := public.snap_to_cell(new.snapped_geom);
  end if;
  return new;
end $$;

revoke execute on function public.tg_animal_sightings_snap() from public, anon, authenticated;

create trigger animal_sightings_snap
before insert or update of snapped_geom on public.animal_sightings
for each row execute function public.tg_animal_sightings_snap();

-- ============================================================
-- animal_sighting_coords — 정확 좌표 분리 테이블 (PRD §12.1 계층 2·3)
-- ★ authenticated에 grant하지 않는다 = PostgREST로 조회 자체가 불가.
--   접근은 get_sighting_coords() RPC 한 곳뿐이며, 정책은 이중 방어로 남긴다.
-- ============================================================
create table public.animal_sighting_coords (
  sighting_id uuid primary key references public.animal_sightings(id) on delete cascade,
  geom        extensions.geography(Point, 4326) not null
);

alter table public.animal_sighting_coords enable row level security;

revoke all on public.animal_sighting_coords from anon, authenticated;

-- 이중 방어(테이블 grant가 실수로 열려도): 본인 기록 or 신뢰 contributor만
create policy animal_sighting_coords_select on public.animal_sighting_coords
  for select using (
    exists (
      select 1 from public.animal_sightings s
      where s.id = sighting_id
        and (s.user_id = auth.uid() or public.is_trusted_contributor(s.animal_id))
    )
  );

-- ============================================================
-- animal_media — media-ingest EF 무수정 재사용 ({userId}/ 경로 규약, EXIF 소거 보장)
-- ============================================================
create table public.animal_media (
  id           uuid primary key default gen_random_uuid(),
  sighting_id  uuid not null references public.animal_sightings(id) on delete cascade,
  storage_path text not null,
  created_at   timestamptz not null default now()
);

create index animal_media_sighting on public.animal_media (sighting_id);

alter table public.animal_media enable row level security;

-- storage_path가 '{userId}/...' 규약이라 경로 자체가 기록자를 드러낸다 — 서클 내부로 제한.
-- 발견 탭 카드의 대표 사진은 find_nearby_animal_candidates(definer)가 공급한다.
create policy animal_media_select on public.animal_media
  for select using (
    exists (select 1 from public.animal_sightings s
            where s.id = sighting_id
              and (s.user_id = auth.uid() or public.is_caretaker(s.animal_id))));

-- ============================================================
-- duplicate_candidates — 라벨 축적 전용 (PRD §10.1: 자동 병합 금지)
-- 오병합은 비가역 손상이라 이 테이블은 판정을 쌓기만 하고 아무것도 실행하지 않는다.
-- ============================================================
create table public.duplicate_candidates (
  id         uuid primary key default gen_random_uuid(),
  animal_a   uuid not null references public.community_animals(id) on delete cascade,
  animal_b   uuid not null references public.community_animals(id) on delete cascade,
  labeled_by uuid references auth.users(id) on delete set null,
  label      text not null check (label in ('same','different','unknown')),
  created_at timestamptz not null default now(),
  constraint duplicate_candidates_ordered check (animal_a < animal_b)
);

create unique index duplicate_candidates_unique
  on public.duplicate_candidates (animal_a, animal_b, labeled_by)
  where labeled_by is not null;

alter table public.duplicate_candidates enable row level security;

create policy duplicate_candidates_select on public.duplicate_candidates
  for select using (labeled_by = auth.uid());   -- 남의 판정은 안 보인다 (편향 방지)

-- ============================================================
-- 기록 → Contributor 등재·승격·카운터 (AFTER INSERT on animal_sightings)
-- trusted 승격: 기록 5회 이상 AND 최초 기록 7일 경과. 만 14~18세는 승격 제외
-- (v1.1 §11.4 — 미성년은 상세 위치 접근 대상이 아니다).
-- ============================================================
create or replace function public.tg_animal_sighting_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_count int;
  v_first timestamptz;
  v_minor boolean;
begin
  update community_animals
  set sighting_count = sighting_count + 1,
      last_seen_at = greatest(coalesce(last_seen_at, new.created_at), new.created_at),
      updated_at = now()
  where id = new.animal_id;

  if new.user_id is null then
    return new;
  end if;

  insert into animal_contributors (animal_id, user_id, first_sighting_at, sighting_count)
  values (new.animal_id, new.user_id, new.created_at, 1)
  on conflict (animal_id, user_id) do update
    set sighting_count = animal_contributors.sighting_count + 1
  returning sighting_count, first_sighting_at into v_count, v_first;

  -- 신규 contributor면 프로필 카운터도 올린다
  if v_count = 1 then
    update community_animals set contributor_count = contributor_count + 1
    where id = new.animal_id;
  end if;

  select coalesce(is_minor(p.birthdate), false) into v_minor
  from profiles p where p.user_id = new.user_id;

  if v_count >= 5 and v_first <= now() - interval '7 days' and not coalesce(v_minor, false) then
    update animal_contributors set tier = 'trusted'
    where animal_id = new.animal_id and user_id = new.user_id and tier = 'contributor';
  end if;

  return new;
end $$;

revoke execute on function public.tg_animal_sighting_after() from public, anon, authenticated;

create trigger animal_sightings_after
after insert on public.animal_sightings
for each row execute function public.tg_animal_sighting_after();

-- ============================================================
-- posts 주체 폴리모픽 선반영 (Design §1.8 — V2 통합의 계약)
-- 기존 동작 완전 불변이 요구사항이다:
--   · subject_id는 트리거가 author_pet_id를 그대로 미러링 → 클라이언트 INSERT 무변경
--   · 펫 삭제(FK set null) 시에도 트리거가 subject_id를 같이 비워 check가 깨지지 않는다
--   · 조회면(for_you_feed·팔로잉)은 subject_type='pet' 명시 필터
-- ============================================================
alter table public.posts
  add column subject_type text not null default 'pet'
    check (subject_type in ('pet','community_animal')),
  add column subject_id uuid;

update public.posts set subject_id = author_pet_id;

create or replace function public.tg_posts_subject_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- 주체는 생성 후 불변이다. RLS UPDATE 정책은 컬럼을 구분하지 못하므로
  -- (posts_update_own은 actor_user_id만 본다) 트리거가 유일한 강제 지점이다.
  --
  -- 단 하나의 예외: author_pet_id → null. 펫 삭제 시 FK on delete set null이 실행하는
  -- 익명화("삭제된 프로필") 경로이며, 이걸 막으면 펫 삭제·계정 삭제가 통째로 실패한다
  -- (전체 스윕이 05_account_delete로 잡았다). 다른 주체로 "갈아타는" 변경만 막는다.
  if tg_op = 'UPDATE'
     and (new.subject_type is distinct from old.subject_type
          or (new.author_pet_id is not null
              and new.author_pet_id is distinct from old.author_pet_id)
          or (new.subject_type = 'community_animal'
              and new.subject_id is distinct from old.subject_id))
     and current_setting('request.jwt.claims', true)::jsonb->>'role' is distinct from 'service_role'
     and auth.uid() is not null then
    raise exception 'post subject is immutable' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  if new.subject_type = 'pet' then
    new.subject_id := new.author_pet_id;   -- 미러링 — 구 클라이언트 경로 무변경
  end if;
  return new;
end $$;

revoke execute on function public.tg_posts_subject_sync() from public, anon, authenticated;

create trigger posts_subject_sync
before insert or update on public.posts
for each row execute function public.tg_posts_subject_sync();

alter table public.posts add constraint posts_subject_consistent check (
  (subject_type = 'pet' and subject_id is not distinct from author_pet_id)
  or (subject_type = 'community_animal' and subject_id is not null and author_pet_id is null)
);

create index posts_subject on public.posts (subject_type, subject_id, created_at desc);

-- 클라이언트 직접 INSERT는 펫 주체로만 — 길동물 게시는 create_animal_post RPC 경유.
-- ★0017의 챌린지 참가 검증 조건을 반드시 함께 옮긴다 — 정책 재정의는 누적이 아니라 교체다
--   (이 조건을 빠뜨려 pgTAP 11-⑧ '미참가 챌린지 태그 게시 차단'이 뚫렸다).
drop policy posts_insert_own on public.posts;
create policy posts_insert_own on public.posts
  for insert with check (
    actor_user_id = auth.uid()
    and status = 'published'
    and featured = false
    and subject_type = 'pet'                     -- 0026: 길동물 주체는 RPC 경유만
    and author_pet_id is not null
    and public.is_guardian(author_pet_id)
    and exists (select 1 from public.pets p where p.id = author_pet_id and p.status = 'active')
    and (challenge_id is null or exists (        -- 0017 승계
      select 1 from public.challenge_participants cp
      where cp.challenge_id = posts.challenge_id and cp.pet_id = posts.author_pet_id))
  );

-- For You: 길동물 게시물 제외 (V2에서 이 한 줄을 여는 것이 통합이다)
-- 0023 시그니처 유지 — create or replace가 PUBLIC 실행권을 복원하므로 하드닝 재적용 필수(0011)
create or replace function public.for_you_feed(
  p_pet_id uuid default null,
  p_before timestamptz default null,
  p_limit  int default 20,
  p_offset int default 0
) returns setof public.posts
language sql stable
set search_path = public
as $$
  select p.*
  from posts p
  left join pet_public_profiles ap on ap.id = p.author_pet_id
  where p.status = 'published'
    and p.kind <> 'short'
    and p.subject_type = 'pet'        -- 0026: 길동물은 발견 탭 전용 (V2에서 개방)
    and (p_before is null or p.created_at < p_before)
  order by
    ( exp(-extract(epoch from (now() - p.created_at)) / 129600.0)
      + 0.3 * ln(1 + p.like_count)
      + 0.6 * ln(1 + p.comment_count)
      + case when p_pet_id is not null
                  and ap.species = (select species from pets where id = p_pet_id)
             then 0.5 else 0 end
      + case when coalesce(ap.is_official, false) or p.featured then 0.8 else 0 end
      + case when p_pet_id is not null and exists (
               select 1 from follows f
               where f.follower_pet_id = p_pet_id and f.followee_pet_id = p.author_pet_id)
             then 0.4 else 0 end
    ) desc,
    p.created_at desc,
    p.id desc
  limit least(greatest(p_limit, 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

revoke execute on function public.for_you_feed(uuid, timestamptz, int, int) from public, anon;
grant execute on function public.for_you_feed(uuid, timestamptz, int, int) to authenticated, service_role;

-- ============================================================
-- 공개 카드 뷰 — 발견 탭·지도의 유일한 조회면 (Design §1.10)
-- 소유자 권한 뷰(pet_public_profiles 패턴): 셀 중심·반경 버킷·집계만 내보낸다.
-- suspended면 위치를 마스킹한다 (신고 킬스위치 — P2에서 트리거 연결).
-- ※ Supabase advisor 'security_definer_view' 대상 — 의도된 설계
-- ============================================================
create view public.community_animal_cards as
  select
    a.id, a.handle, a.name, a.species, a.sex, a.neutered, a.features_text,
    a.status, a.is_verified, a.contributor_count, a.sighting_count, a.last_seen_at,
    a.first_discoverer_id,
    case when a.status = 'suspended' then null else a.area_label end as area_label,
    case when a.status = 'suspended' then null
         else extensions.ST_Y(agg.cell) end as cell_lat,
    case when a.status = 'suspended' then null
         else extensions.ST_X(agg.cell) end as cell_lng,
    case when a.status = 'suspended' then null
         when agg.cell_count > 1 then '~500m' else '~300m' end as radius_bucket,
    coalesce(agg.fed_today, false)     as fed_today,
    coalesce(agg.watered_today, false) as watered_today,
    a.created_at
  from public.community_animals a
  left join lateral (
    select
      -- 최근 30일 기록의 최빈 셀(동률이면 최신) — 재랜덤화 없이 결정적
      (select s.snapped_geom from public.animal_sightings s
       where s.animal_id = a.id and s.created_at > now() - interval '30 days'
         and s.snapped_geom is not null
       group by s.snapped_geom
       order by count(*) desc, max(s.created_at) desc
       limit 1) as cell,
      (select count(distinct s.snapped_geom) from public.animal_sightings s
       where s.animal_id = a.id and s.created_at > now() - interval '30 days'
         and s.snapped_geom is not null) as cell_count,
      (select true from public.animal_sightings s
       where s.animal_id = a.id and s.kind = 'fed'
         and s.created_at > date_trunc('day', now()) limit 1) as fed_today,
      (select true from public.animal_sightings s
       where s.animal_id = a.id and s.kind = 'watered'
         and s.created_at > date_trunc('day', now()) limit 1) as watered_today
  ) agg on true
  where a.status <> 'merged';

grant select on public.community_animal_cards to authenticated;
revoke all on public.community_animal_cards from anon;

-- ============================================================
-- animal_care_log — 프로필 "돌봄" 탭의 공개면 (Design §4 흐름 3)
-- 기록자와 시각은 투명하게 보이되 위치는 담지 않는다: (기록자 × 위치 × 시각) 결합이
-- 개인 이동 패턴 재구성으로 이어지기 때문이다 (적대적 검증 지적).
-- ============================================================
create view public.animal_care_log as
  select s.id, s.animal_id, s.kind, s.created_at,
         p.handle as recorder_handle, p.display_name as recorder_name
  from public.animal_sightings s
  join public.community_animals a on a.id = s.animal_id
  left join public.profiles p on p.user_id = s.user_id
  where a.status not in ('suspended','merged')
    and s.kind in ('sighted','fed','watered','med');

grant select on public.animal_care_log to authenticated;
revoke all on public.animal_care_log from anon;

-- ============================================================
-- RPC ① find_nearby_animal_candidates — 등록 전 사전 비교 (PRD §10.1)
-- 요청 좌표도 스냅해서 비교한다 — 원좌표는 이 경로에 존재하지 않는다.
-- ============================================================
create or replace function public.find_nearby_animal_candidates(
  p_lat     double precision,
  p_lng     double precision,
  p_species text default null,
  p_radius_m int default 1000
) returns table (
  animal_id      uuid,
  handle         text,
  name           text,
  species        text,
  approx_distance_m int,
  last_seen_at   timestamptz,
  sighting_count int,
  media_path     text
)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_cell extensions.geometry;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  v_cell := public.snap_to_cell(extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326));

  return query
  select a.id, a.handle::text, a.name, a.species,
         -- 셀 중심 간 거리 — 100m 단위로 뭉개 정밀도 역산을 막는다
         (round(extensions.ST_Distance(c.cell::extensions.geography,
                                       v_cell::extensions.geography) / 100.0) * 100)::int,
         a.last_seen_at, a.sighting_count, c.media_path
  from community_animals a
  join lateral (
    select s.snapped_geom as cell,
           (select m.storage_path from animal_media m
            where m.sighting_id = s.id order by m.created_at limit 1) as media_path
    from animal_sightings s
    where s.animal_id = a.id and s.snapped_geom is not null   -- 위치 없는 일상 글은 제외
    order by s.created_at desc
    limit 1
  ) c on true
  where a.status in ('active','inactive')
    and (p_species is null or a.species = p_species)
    and extensions.ST_DWithin(c.cell::extensions.geography,
                              v_cell::extensions.geography,
                              least(greatest(coalesce(p_radius_m, 1000), 100), 3000))
  order by extensions.ST_Distance(c.cell::extensions.geography, v_cell::extensions.geography)
  limit 10;
end $$;

revoke execute on function public.find_nearby_animal_candidates(double precision, double precision, text, int)
  from public, anon;
grant execute on function public.find_nearby_animal_candidates(double precision, double precision, text, int)
  to authenticated, service_role;

-- ============================================================
-- RPC ② register_community_animal — 사전 비교 검토가 등록의 전제 (PRD §10.1)
-- 후보를 하나도 검토하지 않으면 거부한다. 검토 결과는 'different' 라벨로 축적된다.
-- ============================================================
create or replace function public.register_community_animal(
  p_name          text,
  p_species       text,
  p_lat           double precision,
  p_lng           double precision,
  p_idempotency_key uuid,
  p_reviewed_ids  uuid[] default '{}',
  p_dog_report_ack boolean default false,
  p_handle        text default null,
  p_sex           text default 'unknown',
  p_neutered      text default 'unknown',
  p_features_text text default null,
  p_area_label    text default null,
  p_note          text default null,
  p_media_paths   text[] default '{}'
) returns public.community_animals
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_user    uuid := auth.uid();
  v_animal  public.community_animals;
  v_handle  text;
  v_exists  uuid;
  v_sighting uuid;
  v_candidates int;
  v_path    text;
  v_geom    extensions.geometry;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if p_species not in ('dog','cat') then
    raise exception 'invalid species' using errcode = 'P0001', hint = 'UNKNOWN';
  end if;

  -- 멱등: 같은 키로 재호출하면 기존 결과를 돌려준다 (오프라인 큐 재전송)
  select a.* into v_animal
  from community_animals a
  join animal_sightings s on s.animal_id = a.id
  where s.idempotency_key = p_idempotency_key;
  if found then
    return v_animal;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  perform check_rate_limit('animal_register', 5, interval '24 hours');

  v_geom := extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326);

  -- ★ 사전 중복 비교 강제: 주변에 후보가 있는데 검토하지 않았으면 등록 거부
  -- 후보 "개수"만 비교하면 같은 id를 여러 번 넣어 우회된다 — 실제 후보 집합과의 교집합으로 센다
  select count(*) into v_candidates
  from find_nearby_animal_candidates(p_lat, p_lng, p_species, 1000) c
  where not (c.animal_id = any (coalesce(p_reviewed_ids, '{}')));
  if v_candidates > 0 then
    raise exception 'nearby candidates must be reviewed first'
      using errcode = 'P0001', hint = 'DUPLICATE_REVIEW_REQUIRED';
  end if;

  -- 강아지는 지자체 신고 안내가 건너뛸 수 없는 필수 단계다 (v1.1 §10.6)
  if p_species = 'dog' and not coalesce(p_dog_report_ack, false) then
    raise exception 'dog report acknowledgement required'
      using errcode = 'P0001', hint = 'CONSENT_REQUIRED';
  end if;

  -- handle: pets와 community_animals 두 네임스페이스 모두 검사 (V2에서 공통 테이블로 통합)
  v_handle := nullif(lower(trim(p_handle)), '');
  if v_handle is not null and v_handle !~ '^[a-z0-9_.]{3,30}$' then
    raise exception 'invalid handle format' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end if;
  if v_handle is null then
    v_handle := 'animal_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  end if;
  perform pg_advisory_xact_lock(hashtext('pawcket_handle'));
  if exists (select 1 from pets where handle = v_handle::extensions.citext)
     or exists (select 1 from community_animals where handle = v_handle::extensions.citext) then
    raise exception 'handle taken' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end if;

  insert into community_animals (
    handle, name, species, sex, neutered, features_text, area_label,
    first_discoverer_id,
    dog_report_acknowledged_at)
  values (
    v_handle::extensions.citext, p_name, p_species,
    coalesce(p_sex,'unknown'), coalesce(p_neutered,'unknown'),
    p_features_text, p_area_label, v_user,
    case when p_species = 'dog' then now() else null end)
  returning * into v_animal;

  -- 첫 목격 기록 + 정확 좌표 (분리 저장)
  insert into animal_sightings (animal_id, user_id, kind, note, snapped_geom,
                                idempotency_key, batch_key)
  values (v_animal.id, v_user, 'sighted', p_note, v_geom, p_idempotency_key, p_idempotency_key)
  returning id into v_sighting;

  insert into animal_sighting_coords (sighting_id, geom)
  values (v_sighting, extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326)::extensions.geography);

  foreach v_path in array coalesce(p_media_paths, '{}') loop
    if v_path not like v_user::text || '/%' then
      raise exception 'invalid media path' using errcode = 'P0001', hint = 'MEDIA_REJECTED';
    end if;
    insert into animal_media (sighting_id, storage_path) values (v_sighting, v_path);
  end loop;

  -- 검토한 후보들과 'different' 라벨 축적 (자동 병합은 하지 않는다 — 라벨만)
  foreach v_exists in array coalesce(p_reviewed_ids, '{}') loop
    insert into duplicate_candidates (animal_a, animal_b, labeled_by, label)
    values (least(v_animal.id, v_exists), greatest(v_animal.id, v_exists), v_user, 'different')
    on conflict do nothing;
  end loop;

  -- 트리거(카운터·last_seen_at) 반영분을 다시 읽는다
  select * into v_animal from community_animals c where c.id = v_animal.id;
  return v_animal;
end $$;

revoke execute on function public.register_community_animal(
  text, text, double precision, double precision, uuid, uuid[], boolean,
  text, text, text, text, text, text, text[]) from public, anon;
grant execute on function public.register_community_animal(
  text, text, double precision, double precision, uuid, uuid[], boolean,
  text, text, text, text, text, text, text[]) to authenticated, service_role;

-- ============================================================
-- RPC ③ confirm_sighting — "이 아이 맞아요" (PRD §10.4)
-- 목격 + 밥/물 확인을 단일 호출로. 멱등키로 오프라인 재전송을 흡수한다.
-- ============================================================
create or replace function public.confirm_sighting(
  p_animal_id uuid,
  p_kinds     text[],
  p_lat       double precision,
  p_lng       double precision,
  p_idempotency_key uuid,
  p_note      text default null,
  p_media_paths text[] default '{}'
) returns setof public.animal_sightings
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_user   uuid := auth.uid();
  v_status text;
  v_geom   extensions.geometry;
  v_kind   text;
  v_sighting uuid;
  v_path   text;
  v_idx    int := 0;
  v_key    uuid;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;

  -- 멱등: 같은 배치가 이미 있으면 그 호출이 만든 행 전체를 그대로 반환
  if exists (select 1 from animal_sightings where batch_key = p_idempotency_key) then
    return query
      select * from animal_sightings where batch_key = p_idempotency_key order by created_at;
    return;
  end if;

  select status into v_status from community_animals where id = p_animal_id;
  if v_status is null then
    raise exception 'animal not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_status = 'suspended' then
    raise exception 'animal suspended' using errcode = 'P0001', hint = 'ANIMAL_SUSPENDED';
  end if;
  if v_status not in ('active','inactive') then
    raise exception 'animal not active' using errcode = 'P0001', hint = 'ANIMAL_NOT_ACTIVE';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  perform check_rate_limit('animal_sighting', 30, interval '24 hours');

  v_geom := extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326);

  -- 휴면이었다면 목격으로 되살아난다
  if v_status = 'inactive' then
    update community_animals set status = 'active' where id = p_animal_id;
  end if;

  -- 중복 원소는 파생 멱등키가 같아 conflict로 흡수되지만, 정규화해 의도를 명확히 한다
  foreach v_kind in array (
    select coalesce(array_agg(distinct k), array['sighted'])
    from unnest(coalesce(nullif(p_kinds, '{}'), array['sighted'])) k) loop
    if v_kind not in ('sighted','fed','watered','med') then
      raise exception 'invalid sighting kind' using errcode = 'P0001', hint = 'UNKNOWN';
    end if;
    -- 여러 kind를 한 호출로 기록하므로 멱등키를 kind별로 파생한다 (첫 kind = 원본 키).
    -- md5 파생 — uuid-ossp 등 확장 의존 없이 결정적이다.
    v_key := case when v_idx = 0 then p_idempotency_key
                  else md5(p_idempotency_key::text || ':' || v_kind)::uuid end;
    v_sighting := null;   -- ★on conflict do nothing이면 returning이 없어 이전 값이 남는다
    insert into animal_sightings (animal_id, user_id, kind, note, snapped_geom,
                                  idempotency_key, batch_key)
    values (p_animal_id, v_user, v_kind, case when v_idx = 0 then p_note else null end,
            v_geom, v_key, p_idempotency_key)
    on conflict (idempotency_key) do nothing
    returning id into v_sighting;

    if v_sighting is not null then
      insert into animal_sighting_coords (sighting_id, geom)
      values (v_sighting,
              extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326)::extensions.geography);

      if v_idx = 0 then
        foreach v_path in array coalesce(p_media_paths, '{}') loop
          if v_path not like v_user::text || '/%' then
            raise exception 'invalid media path' using errcode = 'P0001', hint = 'MEDIA_REJECTED';
          end if;
          insert into animal_media (sighting_id, storage_path) values (v_sighting, v_path);
        end loop;
      end if;
    end if;
    v_idx := v_idx + 1;
  end loop;

  return query
    select * from animal_sightings where batch_key = p_idempotency_key order by created_at;
end $$;

revoke execute on function public.confirm_sighting(uuid, text[], double precision, double precision, uuid, text, text[])
  from public, anon;
grant execute on function public.confirm_sighting(uuid, text[], double precision, double precision, uuid, text, text[])
  to authenticated, service_role;

-- ============================================================
-- RPC ④ get_sighting_coords — 위치 계층 2·3 접근 (PRD §12.1)
-- 본인 기록(계층 2) 또는 신뢰 contributor(계층 3)에게만 정확 좌표를 준다.
-- ============================================================
create or replace function public.get_sighting_coords(p_sighting_id uuid)
returns table (lat double precision, lng double precision)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_animal uuid;
  v_owner  uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  select s.animal_id, s.user_id into v_animal, v_owner
  from animal_sightings s where s.id = p_sighting_id;
  if v_animal is null then
    raise exception 'sighting not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_owner is distinct from auth.uid() and not is_trusted_contributor(v_animal) then
    raise exception 'precise location is restricted' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;

  return query
    select extensions.ST_Y(c.geom::extensions.geometry),
           extensions.ST_X(c.geom::extensions.geometry)
    from animal_sighting_coords c where c.sighting_id = p_sighting_id;
end $$;

revoke execute on function public.get_sighting_coords(uuid) from public, anon;
grant execute on function public.get_sighting_coords(uuid) to authenticated, service_role;

-- ============================================================
-- RPC ⑤ create_animal_post — 길동물 일상 게시물 (posts 폴리모픽 주체)
-- posts에 직접 저장한다 — V2 통합 시 이관 경로가 필요 없다.
-- ============================================================
create or replace function public.create_animal_post(
  p_animal_id uuid,
  p_body      text,
  p_idempotency_key uuid,
  p_lat       double precision default null,
  p_lng       double precision default null,
  p_media     jsonb default '[]'
) returns public.posts
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_user   uuid := auth.uid();
  v_status text;
  v_post   public.posts;
  v_sighting uuid;
  v_item   jsonb;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if not is_caretaker(p_animal_id) then
    raise exception 'not a contributor' using errcode = 'P0001', hint = 'NOT_CONTRIBUTOR';
  end if;

  select p.* into v_post from posts p
  join animal_sightings s on s.post_id = p.id
  where s.idempotency_key = p_idempotency_key;
  if found then
    return v_post;
  end if;

  select status into v_status from community_animals where id = p_animal_id;
  if v_status = 'suspended' then
    raise exception 'animal suspended' using errcode = 'P0001', hint = 'ANIMAL_SUSPENDED';
  end if;
  if v_status not in ('active','inactive') then
    raise exception 'animal not active' using errcode = 'P0001', hint = 'ANIMAL_NOT_ACTIVE';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  perform check_rate_limit('animal_post', 20, interval '24 hours');

  insert into posts (actor_user_id, author_pet_id, subject_type, subject_id, body, kind, featured)
  values (v_user, null, 'community_animal', p_animal_id, p_body, 'photo', false)
  returning * into v_post;

  for v_item in select * from jsonb_array_elements(coalesce(p_media, '[]'::jsonb)) loop
    if (v_item->>'storage_path') not like v_user::text || '/%' then
      raise exception 'invalid media path' using errcode = 'P0001', hint = 'MEDIA_REJECTED';
    end if;
    insert into post_media (post_id, storage_path, width, height)
    values (v_post.id, v_item->>'storage_path',
            (v_item->>'width')::int, (v_item->>'height')::int);
  end loop;

  -- ★좌표가 없으면 null로 남긴다. (0,0)을 심으면 카드가 기니만을 가리키고
  --   find_nearby에서 동물이 사라져 중복 검토 게이트가 무력화된다 (적대적 검증이 재현).
  insert into animal_sightings (animal_id, user_id, kind, post_id, snapped_geom,
                                idempotency_key, batch_key)
  values (p_animal_id, v_user, 'daily_post', v_post.id,
          case when p_lat is not null and p_lng is not null
               then extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326) end,
          p_idempotency_key, p_idempotency_key)
  returning id into v_sighting;

  if p_lat is not null and p_lng is not null then
    insert into animal_sighting_coords (sighting_id, geom)
    values (v_sighting,
            extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326)::extensions.geography);
  end if;

  return v_post;
end $$;

revoke execute on function public.create_animal_post(uuid, text, uuid, double precision, double precision, jsonb)
  from public, anon;
grant execute on function public.create_animal_post(uuid, text, uuid, double precision, double precision, jsonb)
  to authenticated, service_role;

-- ============================================================
-- handle 네임스페이스 양방향 강제 (0013 재정의)
-- register_community_animal은 pets를 검사하는데 create_pet/check_handle은
-- community_animals를 몰랐다 — 한 방향만 막히면 충돌은 결국 발생한다.
-- 두 경로가 같은 advisory lock을 잡아 경쟁도 함께 닫는다.
-- ============================================================
create or replace function public.check_handle(p_handle text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_handle text := lower(trim(p_handle));
begin
  perform check_rate_limit('handle_check', 30, interval '1 hour');
  if v_handle !~ '^[a-z0-9_.]{3,30}$' then
    return false;
  end if;
  return not exists (select 1 from pets where handle = v_handle::extensions.citext)
     and not exists (select 1 from community_animals where handle = v_handle::extensions.citext);
end $$;

revoke execute on function public.check_handle(text) from public, anon;
grant execute on function public.check_handle(text) to authenticated, service_role;

create or replace function public.create_pet(
  p_name        text,
  p_species     text,
  p_birthdate   date default null,
  p_weight_kg   numeric default null,
  p_neutered    boolean default null,
  p_handle      text default null,
  p_breed       text default null,
  p_bio         text default null,
  p_avatar_path text default null
) returns public.pets
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_pet public.pets;
  v_handle text;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if p_species not in ('dog','cat') then
    raise exception 'invalid species' using errcode = 'P0001', hint = 'UNKNOWN';
  end if;

  v_handle := nullif(lower(trim(p_handle)), '');
  if v_handle is not null and v_handle !~ '^[a-z0-9_.]{3,30}$' then
    raise exception 'invalid handle format' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end if;
  if v_handle is null then
    v_handle := 'pet_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  end if;

  if p_avatar_path is not null and p_avatar_path not like v_user::text || '/%' then
    raise exception 'invalid avatar path' using errcode = 'P0001', hint = 'MEDIA_REJECTED';
  end if;

  -- 0026: 길동물 네임스페이스까지 검사 (register_community_animal과 같은 락)
  perform pg_advisory_xact_lock(hashtext('pawcket_handle'));
  if exists (select 1 from community_animals where handle = v_handle::extensions.citext) then
    raise exception 'handle taken' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end if;

  begin
    insert into pets (name, species, birthdate, weight_kg, neutered, handle, breed, bio, avatar_path)
    values (p_name, p_species, p_birthdate, p_weight_kg, p_neutered, v_handle, p_breed, p_bio, p_avatar_path)
    returning * into v_pet;
  exception when unique_violation then
    raise exception 'handle taken' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end;

  insert into pet_guardians (pet_id, user_id, role) values (v_pet.id, v_user, 'owner');

  insert into pet_routines (pet_id, type, label, sort_order) values
    (v_pet.id, 'meal',  '식사',      0),
    (v_pet.id, 'water', '물 교체',   1),
    (v_pet.id, 'play',  '놀이',      4);
  if p_species = 'dog' then
    insert into pet_routines (pet_id, type, label, sort_order) values
      (v_pet.id, 'walk',        '산책', 2),
      (v_pet.id, 'brush_teeth', '양치', 3);
  else
    insert into pet_routines (pet_id, type, label, sort_order) values
      (v_pet.id, 'litter',      '배변 공간 정리', 2),
      (v_pet.id, 'brush_teeth', '양치',           3);
  end if;

  return v_pet;
end $$;

-- 하드닝 재적용 (0011 규약 — create or replace가 PUBLIC 실행권을 복원한다)
revoke execute on function
  public.create_pet(text, text, date, numeric, boolean, text, text, text, text)
  from public, anon;
grant execute on function
  public.create_pet(text, text, date, numeric, boolean, text, text, text, text)
  to authenticated, service_role;
