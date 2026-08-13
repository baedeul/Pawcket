-- Pawcket migration 0013: 펫 프로필 승격 — Animal SNS 전환 P1 ①
-- Design v2.0 §3.2 (docs/02-design/features/pawcket.design.md), PRD v2.0 §7.5
--
-- 계정의 사회적 주체를 pet으로 승격한다. handle은 pets 독립 네임스페이스이며
-- profiles.handle은 내부용으로 격하된다(공개 URL은 펫만 해석 — 충돌 없음).

-- ============================================================
-- pets: SNS 프로필 필드
-- ============================================================
alter table public.pets
  add column handle          extensions.citext unique
    check (handle is null or handle::text ~ '^[a-z0-9_.]{3,30}$'),
  add column avatar_path     text,   -- media-ingest 경유 경로만 (EXIF 소거 보장 — create_pet에서 검증)
  add column bio             text check (bio is null or char_length(bio) <= 200),
  add column breed           text check (breed is null or char_length(breed) <= 60),
  add column is_official     boolean not null default false,  -- 공식 계정 — service role 시드만 전환 가능
  add column follower_count  int not null default 0,          -- 0014 트리거 유지 카운터 캐시
  add column following_count int not null default 0;

-- 기존 행 backfill (실사용자 0 — 형식적). 신규 행은 create_pet v2가 생성·검증한다.
update public.pets
set handle = 'pet_' || substr(replace(id::text, '-', ''), 1, 12)
where handle is null;

-- is_official은 클라이언트 UPDATE로 탈취 불가해야 한다 — pets_update_guardian 정책이
-- 컬럼을 구분하지 못하므로 트리거로 강제한다 (service role만 변경 허용).
create or replace function public.tg_pets_protect_official()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_official is distinct from old.is_official
     and current_setting('request.jwt.claims', true)::jsonb->>'role' is distinct from 'service_role'
     and auth.uid() is not null then
    raise exception 'is_official is operator-managed' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  return new;
end $$;
revoke execute on function public.tg_pets_protect_official() from public, anon, authenticated;

create trigger pets_protect_official
before update of is_official on public.pets
for each row execute function public.tg_pets_protect_official();

-- ============================================================
-- 공개 조회 경로: pet_public_profiles 뷰
-- pets RLS(guardian 한정)를 직접 열면 weight_kg·neutered 등 돌봄 필드가 노출된다.
-- 뷰는 소유자 권한으로 실행되어(RLS 우회) 공개 컬럼만 내보내는 것이 의도다.
-- ※ Supabase advisor 'security_definer_view' 경고 대상 — 의도된 설계 (Design v2.0 §3.2)
-- ============================================================
create view public.pet_public_profiles as
  select id, handle, name, species, breed, birthdate, bio, avatar_path,
         status, is_official, follower_count, following_count, created_at
  from public.pets
  where status in ('active', 'memorial');

grant select on public.pet_public_profiles to authenticated;
revoke all on public.pet_public_profiles from anon;

-- ============================================================
-- create_pet v2 — 프로필 필드 추가 (owner 등록·기본 루틴 시드 로직은 0005 원본 유지)
-- p_handle 미지정 시 서버가 임시 handle 자동 생성 (프로필에서 변경 가능) —
-- 온보딩 외 경로(가족 초대 흐름 등)와 P1↔P2 사이의 구앱 호환을 지킨다.
-- ============================================================
drop function public.create_pet(text, text, date, numeric, boolean);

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

  -- handle: 지정 시 형식 검증, 미지정 시 자동 생성 (unique 충돌 시 HANDLE_TAKEN)
  v_handle := nullif(lower(trim(p_handle)), '');
  if v_handle is not null and v_handle !~ '^[a-z0-9_.]{3,30}$' then
    raise exception 'invalid handle format' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end if;
  if v_handle is null then
    v_handle := 'pet_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  end if;

  -- 아바타는 media-ingest가 만든 본인 경로만 (EXIF 소거 보장 — 0003 post_media와 동일 규약)
  if p_avatar_path is not null and p_avatar_path not like v_user::text || '/%' then
    raise exception 'invalid avatar path' using errcode = 'P0001', hint = 'MEDIA_REJECTED';
  end if;

  begin
    insert into pets (name, species, birthdate, weight_kg, neutered, handle, breed, bio, avatar_path)
    values (p_name, p_species, p_birthdate, p_weight_kg, p_neutered, v_handle, p_breed, p_bio, p_avatar_path)
    returning * into v_pet;
  exception when unique_violation then
    raise exception 'handle taken' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end;

  insert into pet_guardians (pet_id, user_id, role) values (v_pet.id, v_user, 'owner');

  -- 종별 기본 루틴(=미션) 시드 (0005 원본과 동일)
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

-- 새 시그니처에 하드닝 재적용 (0011 규약 — create가 PUBLIC 실행권을 기본 부여하는 회귀 차단)
revoke execute on function
  public.create_pet(text, text, date, numeric, boolean, text, text, text, text)
  from public, anon;
grant execute on function
  public.create_pet(text, text, date, numeric, boolean, text, text, text, text)
  to authenticated, service_role;

-- ============================================================
-- check_handle — 온보딩 실시간 중복 검사 (가용 여부만 반환, 열거 남용은 rate limit)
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
  return not exists (select 1 from pets where handle = v_handle::extensions.citext);
end $$;

revoke execute on function public.check_handle(text) from public, anon;
grant execute on function public.check_handle(text) to authenticated, service_role;
