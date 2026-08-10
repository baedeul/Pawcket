-- Pawcket migration 0010: Rate limit (Act-5 A-1 — Design §7, 분석 잔여 E)
-- 대상: 신고 10건/시간, 가족 초대 5건/일, media-ingest 20건/시간

create table public.rate_limit_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  action     text not null,
  created_at timestamptz not null default now()
);

create index rate_limit_events_lookup
  on public.rate_limit_events (user_id, action, created_at desc);

alter table public.rate_limit_events enable row level security;
-- 정책 의도적으로 없음 — 클라이언트 직접 접근 차단 (definer 함수·service role 전용)
revoke all on public.rate_limit_events from anon, authenticated;

-- 초과 시 hint='RATE_LIMITED'로 기존 codeFromRpcHint 규약에 태운다 (Design §4 에러 규약)
-- p_user_id는 service role(EF) 호출 전용 — authenticated 세션에서는 auth.uid()가 강제되어
-- 타인 쿼터를 소모시키는 griefing이 불가능하다.
create or replace function public.check_rate_limit(
  p_action  text,
  p_limit   int,
  p_window  interval,
  p_user_id uuid default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user  uuid;
  v_count int;
begin
  -- authenticated 세션에서는 p_user_id를 무시하고 auth.uid()를 강제 (타인 쿼터 소모 방지)
  v_user := case when auth.uid() is not null then auth.uid() else p_user_id end;
  if v_user is null then
    return; -- 식별 불가 호출은 제한하지 않음 (cron 등)
  end if;

  -- 기회적 청소: 이 사용자·액션의 7일 초과분 제거 (인덱스 범위 내, 무한 팽창 방지)
  delete from rate_limit_events
  where user_id = v_user and action = p_action and created_at < now() - interval '7 days';

  select count(*) into v_count
  from rate_limit_events
  where user_id = v_user and action = p_action and created_at > now() - p_window;

  if v_count >= p_limit then
    -- 한계: raise가 트랜잭션을 롤백하므로 "초과 시도" 자체는 기록에 남지 않는다.
    -- 남용 패턴 탐지가 필요해지면 pg_background/별도 로그 경로로 승격할 것.
    raise exception 'rate limit exceeded for %', p_action
      using errcode = 'P0001', hint = 'RATE_LIMITED';
  end if;

  insert into rate_limit_events (user_id, action) values (v_user, p_action);
end $$;

-- ① 신고: 클라이언트 직접 INSERT 경로이므로 트리거가 유일한 강제 지점.
--    'reports_r...' < 'reports_t...' 알파벳 순서로 triage 트리거보다 먼저 실행된다.
create or replace function public.tg_reports_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform check_rate_limit('report', 10, interval '1 hour');
  return new;
end $$;

create trigger reports_rate_limit before insert on public.reports
for each row execute function public.tg_reports_rate_limit();

-- ② 가족 초대: invite_guardian 재정의 (0001 원본 + 서두 rate check)
create or replace function public.invite_guardian(p_pet_id uuid, p_role text default 'family')
returns public.guardian_invites
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_invite public.guardian_invites;
begin
  perform check_rate_limit('invite', 5, interval '24 hours');
  if not exists (select 1 from pet_guardians
                 where pet_id = p_pet_id and user_id = v_user and role = 'owner') then
    raise exception 'only owner can invite' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  if (select count(*) from pet_guardians where pet_id = p_pet_id and role <> 'owner') >= 1 then
    raise exception 'guardian limit reached' using errcode = 'P0001', hint = 'GUARDIAN_LIMIT';
  end if;
  insert into guardian_invites (pet_id, inviter_id, role)
  values (p_pet_id, v_user, p_role)
  returning * into v_invite;
  return v_invite;
end $$;

-- ③ media-ingest는 EF에서 rpc('check_rate_limit', { p_user_id })로 호출 (service role)
-- 이벤트 청소는 0011 push cron에 위임 예정 (7일 초과분 삭제)
