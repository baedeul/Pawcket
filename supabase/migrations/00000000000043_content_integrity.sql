-- 0043: 콘텐츠 무결성 Batch 4 (외부 점검 #1·#2·#3·#4·#5, 2026-09-20)
--
-- ① posts 카운터·featured·운영 상태는 서버 소유 (#1·#2)
--    posts_update_own(0015)은 열을 제한하지 않아 작성자가 like_count를 -1로 쓰거나(for_you_feed의
--    ln(1+x)가 터진다), hidden_pending/removed를 published로 되돌리거나 featured를 켤 수 있었다.
--    정책은 그대로 두고 BEFORE UPDATE 트리거가 **클라이언트 세션**(current_user = 'authenticated',
--    즉 PostgREST 직접 UPDATE)의 변경을 막는다. security definer 함수(카운터·triage 트리거, RPC)와
--    service_role은 current_user가 다르므로 그대로 통과한다 — auth.uid()는 definer 안에서도 같아서
--    기준으로 쓸 수 없다. 비음수 체크 제약도 건다.
-- ② 차단은 양방향 (#3)
--    blocks RLS(blocks_own)는 본인이 건 행만 보여줘서, B 세션의 "A→B 차단" NOT EXISTS는 A→B 행을
--    못 봤다. 차단당한 사실을 노출하지 않으려 blocks 정책을 여는 대신 definer 헬퍼
--    is_blocked_either()로 posts/comments SELECT와 comments/likes INSERT 정책을 교체한다.
-- ③ 가입 완료 강제 (#4)
--    OTP/소셜로 세션만 얻고 signup_complete를 건너뛰어도 create_pet 등이 auth.uid()만 봤다.
--    RPC 7종을 재정의하는 대신(0042 교훈 — 본문 드리프트 위험) 사용자 데이터 테이블의 BEFORE INSERT
--    트리거가 profiles 행을 요구한다. 클라 힌트는 CONSENT_REQUIRED(앱 게이트가 온보딩으로 보낸다).
--    적용 전 실측: preview 5명 중 1명, production 1명 중 1명이 프로필 없음 — 가입 미완 계정이며
--    앱에서는 어차피 온보딩에 머문다.
-- ④ suspended 길동물 원좌표 차단 (#5)
--    get_sighting_coords가 동물 상태를 안 봐서 trusted가 신고 정지 뒤에도 좌표를 받았다.
--    0026 본문 그대로 + 상태 검사 (본문은 마지막 정의 0026에서 복사).

-- ============================================================
-- ① posts 서버 소유 열
-- ============================================================
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'posts_counters_nonneg') then
    alter table public.posts
      add constraint posts_counters_nonneg check (like_count >= 0 and comment_count >= 0);
  end if;
end $$;

create or replace function public.tg_posts_guard_client_update() returns trigger
language plpgsql set search_path = public as $$
begin
  -- 서버 경로(definer 함수·service_role·마이그레이션·테스트 superuser)는 그대로 통과
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.like_count is distinct from old.like_count
     or new.comment_count is distinct from old.comment_count then
    raise exception 'counters are server-owned' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  if new.featured is distinct from old.featured then
    raise exception 'featured is server-owned' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  -- 운영이 숨긴/치운 글은 작성자가 되돌릴 수 없다 (삭제는 허용)
  if old.status in ('hidden_pending', 'removed')
     and new.status is distinct from old.status
     and new.status <> 'deleted' then
    raise exception 'moderated post cannot be republished' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  return new;
end $$;

drop trigger if exists posts_guard_client_update on public.posts;
create trigger posts_guard_client_update
  before update on public.posts
  for each row execute function public.tg_posts_guard_client_update();

revoke execute on function public.tg_posts_guard_client_update() from public, anon, authenticated;

-- ============================================================
-- ② 양방향 차단
-- ============================================================
create or replace function public.is_blocked_either(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_a is not null and p_b is not null and exists (
    select 1 from blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b)
       or (b.blocker_id = p_b and b.blocked_id = p_a))
$$;
revoke execute on function public.is_blocked_either(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_either(uuid, uuid) to authenticated, service_role;

-- posts_select / comments_select — 0015 본문에서 NOT EXISTS만 헬퍼로
drop policy if exists posts_select on public.posts;
create policy posts_select on public.posts
  for select using (
    (status = 'published' and not public.is_blocked_either(auth.uid(), actor_user_id))
    or actor_user_id = auth.uid()
  );
drop policy if exists comments_select on public.comments;
create policy comments_select on public.comments
  for select using (
    (status = 'published' and not public.is_blocked_either(auth.uid(), actor_user_id))
    or actor_user_id = auth.uid()
  );
-- 게시물 작성자와의 차단 관계 — 정책 안의 posts 서브쿼리는 RLS를 타서(차단된 글은 안 보인다)
-- NOT EXISTS가 참이 돼 버린다. definer 헬퍼가 RLS 밖에서 읽는다.
create or replace function public.post_author_blocked(p_post_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select public.is_blocked_either(auth.uid(), p.actor_user_id)
                   from posts p where p.id = p_post_id), false)
$$;
revoke execute on function public.post_author_blocked(uuid) from public, anon;
grant execute on function public.post_author_blocked(uuid) to authenticated, service_role;

-- comments_insert / likes_insert — 0015 본문 + 게시물 작성자와 차단 관계면 거부
drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments
  for insert with check (
    actor_user_id = auth.uid()
    and author_pet_id is not null
    and public.is_guardian(author_pet_id)
    and not public.post_author_blocked(post_id)
  );
drop policy if exists likes_insert on public.likes;
create policy likes_insert on public.likes
  for insert with check (
    actor_user_id = auth.uid() and public.is_guardian(pet_id)
    and not public.post_author_blocked(post_id)
  );

-- ============================================================
-- ③ 가입 완료 강제
-- ============================================================
create or replace function public.has_profile()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where user_id = auth.uid())
$$;
revoke execute on function public.has_profile() from public, anon;
grant execute on function public.has_profile() to authenticated, service_role;

create or replace function public.tg_require_profile() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  if not public.has_profile() then
    raise exception 'profile required' using errcode = 'P0001', hint = 'CONSENT_REQUIRED';
  end if;
  return new;
end $$;
revoke execute on function public.tg_require_profile() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'pets', 'pet_guardians', 'posts', 'comments', 'likes', 'saves', 'follows', 'community_animals', 'animal_sightings', 'animal_contributors', 'routine_logs', 'challenge_participants', 'reports', 'pet_invites'
  ] loop
    execute format('drop trigger if exists require_profile on public.%I', t);
    execute format('create trigger require_profile before insert on public.%I for each row execute function public.tg_require_profile()', t);
  end loop;
end $$;

-- ============================================================
-- ④ get_sighting_coords — 0026 본문 + 동물 상태 검사
-- ============================================================
create or replace function public.get_sighting_coords(p_sighting_id uuid)
returns table (lat double precision, lng double precision)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_animal uuid;
  v_owner  uuid;
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  select s.animal_id, s.user_id into v_animal, v_owner
  from animal_sightings s where s.id = p_sighting_id;
  if v_animal is null then
    raise exception 'sighting not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  -- 0043: 신고 정지·종결된 동물의 원좌표는 본인 기록이라도 닫는다 (#5 — 공개면 마스킹과 같은 규칙)
  select status into v_status from community_animals where id = v_animal;
  if v_status = 'suspended' then
    raise exception 'animal suspended' using errcode = 'P0001', hint = 'ANIMAL_SUSPENDED';
  end if;
  if v_status not in ('active', 'inactive') then
    raise exception 'animal not active' using errcode = 'P0001', hint = 'ANIMAL_NOT_ACTIVE';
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
