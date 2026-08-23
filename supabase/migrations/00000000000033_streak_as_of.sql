-- get_streak에 기준 시각(as-of) 인자를 추가한다 (E-15·FR-22 — 스트릭 타임존 경계 검증).
--
-- 배경: get_streak(uuid)는 지금까지 now()를 직접 호출해 "오늘"을 계산했다. 그래서
-- 23:50/00:10 Asia/Seoul 자정 경계처럼 타임존이 실제로 문제가 되는 순간을 pgTAP
-- 트랜잭션 안에서 결정적으로 재현할 방법이 없었다(시간 여행 메커니즘 부재).
--
-- 시그니처는 기존 호출을 그대로 통과시켜야 한다 — p_as_of를 default now()로 둔
-- **두 번째** 인자로 추가한다. 오버로드(uuid) / (uuid, timestamptz)를 동시에 두면
-- PostgREST가 rpc('get_streak', { p_pet_id })를 어느 쪽에 매칭할지 모호해지므로(둘 다
-- 유효한 함수), 기존 (uuid) 시그니처는 DROP하고 새 시그니처 하나만 남긴다. 기존
-- 클라이언트 호출(apps/mobile xp-service.ts — p_pet_id만 전달)은 두 번째 인자의
-- default로 그대로 통과한다.
drop function if exists public.get_streak(uuid);

create or replace function public.get_streak(p_pet_id uuid, p_as_of timestamptz default now())
returns int
language sql stable security definer set search_path = public as $$
  with tz as (
    select coalesce((select timezone from profiles where user_id = auth.uid()), 'Asia/Seoul') as z
  ),
  today as (
    select (p_as_of at time zone (select z from tz))::date as td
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

-- 하드닝 (0011 규약 — create or replace가 PUBLIC 실행권을 복원하는 회귀 차단).
-- 0016의 하드닝 루프는 옛 시그니처 'public.get_streak(uuid)' 문자열을 참조하지만
-- 그 함수는 이제 없다 — 새 시그니처에 동일한 grant/revoke를 여기서 다시 적용한다.
revoke execute on function public.get_streak(uuid, timestamptz) from public, anon;
grant execute on function public.get_streak(uuid, timestamptz) to authenticated, service_role;
