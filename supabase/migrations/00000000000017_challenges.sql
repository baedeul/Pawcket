-- Pawcket migration 0017: 챌린지 — Animal SNS 전환 P5 (Cold Start의 최소 연결 단위)
-- Design v2.0 §3.2, PRD v2.0 §7.1
--
-- V1 챌린지는 운영 시드 전용(사용자 생성 없음). 참가 주체는 pet, 인증은 챌린지 태그 게시물.
-- 보상(XP·배지)은 원장 유니크가 이중 지급을 차단한다.

create table public.challenges (
  id          uuid primary key default gen_random_uuid(),
  slug        text unique not null,
  title       text not null,
  description text,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  status      text not null default 'draft' check (status in ('draft','active','ended')),
  join_xp     int not null default 10,
  complete_xp int not null default 50,
  badge_code  text references public.badges(code),
  created_at  timestamptz not null default now(),
  check (starts_at < ends_at)
);

create table public.challenge_participants (
  challenge_id  uuid not null references public.challenges(id) on delete cascade,
  pet_id        uuid not null references public.pets(id) on delete cascade,
  actor_user_id uuid not null references auth.users(id) on delete cascade,
  joined_at     timestamptz not null default now(),
  completed_at  timestamptz,   -- 완주 판정은 V1 운영 수동 또는 단순 조건 (Design §11.3)
  primary key (challenge_id, pet_id)   -- ★ 참가 멱등
);

create index challenge_participants_pet on public.challenge_participants (pet_id);

alter table public.challenges enable row level security;
alter table public.challenge_participants enable row level security;

-- 챌린지는 공개 (draft 제외). 생성·수정은 service role만 (쓰기 정책 없음)
create policy challenges_select_public on public.challenges
  for select using (status in ('active','ended'));

-- 참가 목록 공개 (참가 동물 수·발견 요소). INSERT는 join_challenge RPC만
create policy challenge_participants_select_public on public.challenge_participants
  for select using (true);

-- 챌린지 인증 = 태그 게시물 (별도 제출 테이블 없음 — Design 확정)
alter table public.posts
  add column challenge_id uuid references public.challenges(id) on delete set null;

-- posts INSERT 정책 재정의: 태그를 달려면 작성 펫이 해당 챌린지 참가자여야 한다
drop policy posts_insert_own on public.posts;
create policy posts_insert_own on public.posts
  for insert with check (
    actor_user_id = auth.uid()
    and status = 'published'
    and featured = false
    and author_pet_id is not null
    and public.is_guardian(author_pet_id)
    and exists (select 1 from public.pets p where p.id = author_pet_id and p.status = 'active')
    and (challenge_id is null or exists (
      select 1 from public.challenge_participants cp
      where cp.challenge_id = posts.challenge_id and cp.pet_id = posts.author_pet_id))
  );

-- ============================================================
-- join_challenge RPC — guardian·기간 검증 → 멱등 참가 → 참가 XP (Design v2.0 §4)
-- ============================================================
create or replace function public.join_challenge(p_challenge_id uuid, p_pet_id uuid)
returns public.challenge_participants
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_challenge public.challenges;
  v_row public.challenge_participants;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if not is_guardian(p_pet_id) then
    raise exception 'not a guardian' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  if exists (select 1 from pets where id = p_pet_id and status <> 'active') then
    raise exception 'pet is not active' using errcode = 'P0001', hint = 'INVALID_TRANSITION';
  end if;

  select * into v_challenge from challenges where id = p_challenge_id;
  if not found then
    raise exception 'challenge not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_challenge.status <> 'active' or now() < v_challenge.starts_at or now() >= v_challenge.ends_at then
    raise exception 'challenge closed' using errcode = 'P0001', hint = 'CHALLENGE_CLOSED';
  end if;

  -- 멱등 참가: 재참가 시 기존 행 반환 (XP 재지급 없음 — 원장 유니크 이중 방어)
  insert into challenge_participants (challenge_id, pet_id, actor_user_id)
  values (p_challenge_id, p_pet_id, v_user)
  on conflict (challenge_id, pet_id) do nothing
  returning * into v_row;

  if v_row.challenge_id is null then
    select * into v_row from challenge_participants
    where challenge_id = p_challenge_id and pet_id = p_pet_id;
    return v_row;
  end if;

  insert into pet_xp_ledger (pet_id, amount, reason, source_type, source_id)
  values (p_pet_id, v_challenge.join_xp, 'challenge_join', 'challenge', p_challenge_id)
  on conflict (source_type, source_id, reason) do nothing;

  return v_row;
end $$;

revoke execute on function public.join_challenge(uuid, uuid) from public, anon;
grant execute on function public.join_challenge(uuid, uuid) to authenticated, service_role;

-- ============================================================
-- claim_badges 재정의 — challenge_finisher 판정 추가 (0016은 테이블 부재로 제외했다)
-- ============================================================
create or replace function public.claim_badges(p_pet_id uuid)
returns setof text
language plpgsql security definer set search_path = public as $$
declare
  v_streak int;
  v_friends int;
  v_granted text[] := '{}';
  r record;
begin
  if not is_guardian(p_pet_id) then
    raise exception 'not a guardian' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;

  v_streak := get_streak(p_pet_id);
  select count(*)::int into v_friends
  from follows f1
  join follows f2 on f2.follower_pet_id = f1.followee_pet_id
                 and f2.followee_pet_id = f1.follower_pet_id
  where f1.follower_pet_id = p_pet_id;

  for r in select code, criteria from badges loop
    if exists (select 1 from pet_badges where pet_id = p_pet_id and badge_code = r.code) then
      continue;
    end if;
    if (r.criteria ? 'streak' and v_streak >= (r.criteria->>'streak')::int)
       or (r.criteria ? 'friends' and v_friends >= (r.criteria->>'friends')::int)
       or (r.criteria ? 'posts' and exists (
             select 1 from posts where author_pet_id = p_pet_id and status = 'published'))
       or (r.criteria ? 'challenge_completes' and exists (
             select 1 from challenge_participants
             where pet_id = p_pet_id and completed_at is not null)) then
      insert into pet_badges (pet_id, badge_code) values (p_pet_id, r.code)
      on conflict do nothing;
      v_granted := v_granted || r.code;
    end if;
  end loop;

  return query select unnest(v_granted);
end $$;

revoke execute on function public.claim_badges(uuid) from public, anon;
grant execute on function public.claim_badges(uuid) to authenticated, service_role;
