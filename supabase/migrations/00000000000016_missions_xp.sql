-- Pawcket migration 0016: XP·레벨·배지·스트릭 — Animal SNS 전환 P4
-- Design v2.0 §3.2, PRD v2.0 §13
--
-- XP는 pet 귀속 성장치로 point_transactions(user 귀속 보상 재화)와 병존한다 —
-- 점수 분리 원칙(PRD §13.5). 미션(루틴) 엔진의 시그니처·멱등키·슬롯 유니크는 불변이며
-- complete_routine/undo_routine에 원장 append만 추가한다 → 오프라인 큐 무수정.

-- ============================================================
-- XP 원장 (0002 point_transactions 패턴 복제 — 축만 pet)
-- ============================================================
create table public.pet_xp_ledger (
  id          uuid primary key default gen_random_uuid(),
  pet_id      uuid not null references public.pets(id) on delete cascade,
  amount      int not null check (amount <> 0),
  reason      text not null,   -- mission_complete, mission_undo, challenge_join, challenge_complete, ...
  source_type text not null,   -- 'routine_log', 'challenge', ...
  source_id   uuid not null,
  created_at  timestamptz not null default now(),
  unique (source_type, source_id, reason)   -- ★ 이중 적립 원천 차단
);
-- PRD 13.1 "차감 없음"의 해석: 제재성 감점이 없다는 뜻이다. 완료 취소(mission_undo)는
-- 감점이 아니라 적립 정정이며, 음수 원장이 없으면 취소→재완료 farming이 뚫린다
-- (재완료는 새 log id → 새 원장 행 → 재적립).

create index pet_xp_ledger_pet on public.pet_xp_ledger (pet_id, created_at desc);

alter table public.pet_xp_ledger enable row level security;
-- 원장 행은 guardian만 열람. 합계·레벨은 pet_level()이 공개 노출한다.
create policy xp_ledger_select_guardian on public.pet_xp_ledger
  for select using (public.is_guardian(pet_id));
-- INSERT/UPDATE/DELETE 정책 없음 — RPC(security definer)만

-- ============================================================
-- 레벨 곡선 — 테이블 없이 단조 함수 (Design v2.0 §3.2 확정)
-- 레벨 n 도달 누적 XP = 50·n·(n-1): Lv2=100, Lv5=1,000, Lv10=4,500
-- ============================================================
create or replace function public.level_for_xp(p_xp int)
returns int language sql immutable set search_path = public as $$
  select greatest(1, floor((1 + sqrt(1 + greatest(p_xp, 0) / 12.5)) / 2)::int)
$$;

-- 공개 프로필용: XP 합계 + 레벨 (definer — 원장 RLS와 무관하게 합계만 노출)
create or replace function public.pet_level(p_pet_id uuid)
returns table (xp int, level int)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0)::int as xp,
         public.level_for_xp(coalesce(sum(amount), 0)::int) as level
  from pet_xp_ledger where pet_id = p_pet_id
$$;

-- ============================================================
-- 배지 (PRD §13.2)
-- ============================================================
create table public.badges (
  code        text primary key,
  name        text not null,
  description text not null,
  criteria    jsonb   -- 판정 파라미터 (claim_badges가 해석)
);

create table public.pet_badges (
  pet_id     uuid not null references public.pets(id) on delete cascade,
  badge_code text not null references public.badges(code),
  granted_at timestamptz not null default now(),
  primary key (pet_id, badge_code)
);

alter table public.badges enable row level security;
alter table public.pet_badges enable row level security;
create policy badges_select_public on public.badges for select using (true);
create policy pet_badges_select_public on public.pet_badges for select using (true);
-- 쓰기 정책 없음 — claim_badges(definer)·service role만

insert into public.badges (code, name, description, criteria) values
  ('founding_pet',       'Founding Pet',   '파켓의 시작을 함께한 친구',            '{"manual": true}'),
  ('first_post',         '첫 게시물',       '첫 순간을 타임라인에 남겼어요',        '{"posts": 1}'),
  ('friends_1',          '첫 친구',         '서로 팔로우하는 친구 1마리',           '{"friends": 1}'),
  ('friends_3',          '단짝 셋',         '서로 팔로우하는 친구 3마리',           '{"friends": 3}'),
  ('friends_5',          '인싸 반려동물',   '서로 팔로우하는 친구 5마리',           '{"friends": 5}'),
  ('streak_7',           '일주일의 약속',   '7일 연속 미션 완료',                   '{"streak": 7}'),
  ('streak_30',          '한 달의 습관',    '30일 연속 미션 완료',                  '{"streak": 30}'),
  ('streak_100',         '백일의 기적',     '100일 연속 미션 완료',                 '{"streak": 100}'),
  ('challenge_finisher', '챌린지 완주',     '챌린지를 끝까지 해냈어요',             '{"challenge_completes": 1}')
on conflict (code) do nothing;

-- ============================================================
-- 스트릭 — routine_logs 기반 서버 계산 단일 소스 (PRD §13.3, 클라 계산 금지)
-- 하루 1개 이상 완료 = 유지. 펫 단위(가족 중 누가 완료해도). 오늘 미완료면 어제까지 유예.
-- 타임존은 호출자 프로필 기준 (게이트 1 가정: 가구 단일 TZ — 0002 slot_date와 동일 전제)
-- ============================================================
create or replace function public.get_streak(p_pet_id uuid)
returns int
language sql stable security definer set search_path = public as $$
  with tz as (
    select coalesce((select timezone from profiles where user_id = auth.uid()), 'Asia/Seoul') as z
  ),
  today as (
    select (now() at time zone (select z from tz))::date as td
  ),
  days as (
    select distinct slot_date as d from routine_logs where pet_id = p_pet_id
  ),
  anchor as (
    select case
      when exists (select 1 from days where d = (select td from today)) then (select td from today)
      when exists (select 1 from days where d = (select td from today) - 1) then (select td from today) - 1
      else null
    end as a
  )
  select case when (select a from anchor) is null then 0
  else (
    -- anchor부터 하루 간격으로 이어지는 연속 구간의 길이.
    -- 간격이 한 번 벌어지면 d = anchor - rn 등식이 이후 영원히 성립하지 않는다
    -- (d는 행마다 1 이상 감소, rn은 정확히 1 증가).
    select count(*)::int
    from (
      select d, row_number() over (order by d desc) - 1 as rn
      from days
      where d <= (select a from anchor)
    ) s
    where s.d = (select a from anchor) - s.rn::int
  ) end
$$;

-- ============================================================
-- 배지 판정·부여 — 클라이언트가 관련 행동 후 호출 (멱등, 신규 부여분만 반환)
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
    -- challenge_finisher 판정은 0017(challenges 신설)에서 재정의로 추가된다 —
    -- 여기서 참조하면 테이블 부재로 plpgsql 식 플래닝이 실패한다.
    if (r.criteria ? 'streak' and v_streak >= (r.criteria->>'streak')::int)
       or (r.criteria ? 'friends' and v_friends >= (r.criteria->>'friends')::int)
       or (r.criteria ? 'posts' and exists (
             select 1 from posts where author_pet_id = p_pet_id and status = 'published')) then
      insert into pet_badges (pet_id, badge_code) values (p_pet_id, r.code)
      on conflict do nothing;
      v_granted := v_granted || r.code;
    end if;
  end loop;

  return query select unnest(v_granted);
end $$;

-- ============================================================
-- complete_routine v2 — 기존 로직(0002) + 신규 삽입 시 XP append. 시그니처 불변.
-- ============================================================
create or replace function public.complete_routine(
  p_idempotency_key uuid,
  p_pet_id     uuid,
  p_routine_id uuid,
  p_slot_date  date,
  p_slot_key   text default 'daily'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_log routine_logs;
  v_points int := 10;  -- 기본 미션 완료 보상 (PRD 13.1 '낮음')
  v_xp int := 10;      -- pet 귀속 XP (PRD 13.1)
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

  -- 1) 동일 키 재전송(오프라인 큐 재시도) 흡수
  select * into v_log from routine_logs where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('log', to_jsonb(v_log), 'is_new', false, 'completed_by', v_log.completed_by);
  end if;

  -- 2) 슬롯 단위 삽입 — 충돌 시(다른 가족이 먼저 완료) 기존 기록 반환
  insert into routine_logs (idempotency_key, pet_id, routine_id, slot_date, slot_key, completed_by)
  values (p_idempotency_key, p_pet_id, p_routine_id, p_slot_date, p_slot_key, v_user)
  on conflict (pet_id, routine_id, slot_date, slot_key) do nothing
  returning * into v_log;

  if v_log.id is null then
    select * into v_log from routine_logs
    where pet_id = p_pet_id and routine_id = p_routine_id
      and slot_date = p_slot_date and slot_key = p_slot_key;
    return jsonb_build_object('log', to_jsonb(v_log), 'is_new', false, 'completed_by', v_log.completed_by);
  end if;

  -- 3) 신규 기록 → 포인트(user) + XP(pet) 동시 적립 (동일 트랜잭션, 원장 유니크로 재적립 차단)
  insert into point_transactions (user_id, amount, reason, source_type, source_id)
  values (v_user, v_points, 'routine_complete', 'routine_log', v_log.id)
  on conflict (source_type, source_id, reason) do nothing;

  insert into pet_xp_ledger (pet_id, amount, reason, source_type, source_id)
  values (p_pet_id, v_xp, 'mission_complete', 'routine_log', v_log.id)
  on conflict (source_type, source_id, reason) do nothing;

  return jsonb_build_object('log', to_jsonb(v_log), 'is_new', true, 'completed_by', v_user);
end $$;

-- undo v2 — 포인트·XP 반대 원장 append 후 로그 삭제. 시그니처 불변.
create or replace function public.undo_routine(p_log_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_log routine_logs;
begin
  select * into v_log from routine_logs where id = p_log_id;
  if not found or v_log.completed_by <> v_user then
    raise exception 'cannot undo' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  if v_log.completed_at < now() - interval '24 hours' then
    raise exception 'undo window passed' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  insert into point_transactions (user_id, amount, reason, source_type, source_id)
  values (v_user, -10, 'routine_undo', 'routine_log', v_log.id)
  on conflict (source_type, source_id, reason) do nothing;
  insert into pet_xp_ledger (pet_id, amount, reason, source_type, source_id)
  values (v_log.pet_id, -10, 'mission_undo', 'routine_log', v_log.id)
  on conflict (source_type, source_id, reason) do nothing;
  delete from routine_logs where id = p_log_id;
end $$;

-- ============================================================
-- 하드닝 (0011 규약 — create or replace가 PUBLIC 실행권을 복원하는 회귀 차단)
-- ============================================================
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.level_for_xp(int)',
    'public.pet_level(uuid)',
    'public.get_streak(uuid)',
    'public.claim_badges(uuid)',
    'public.complete_routine(uuid, uuid, uuid, date, text)',
    'public.undo_routine(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;
