-- Pawcket migration 0011: 보안 하드닝 (Supabase advisor 지적 반영 — Phase B-2)
-- 1) create or replace가 기본 실행권(PUBLIC)을 복원하는 회귀 차단:
--    definer 함수 전체에서 PUBLIC·anon 회수, 필요한 롤에만 명시 부여
-- 2) 트리거 함수는 RPC 노출 불필요 — 전면 회수 (트리거는 소유자 권한으로 실행되므로 무영향)
-- 3) search_path 미고정 함수 4종 고정
-- 4) citext 확장을 extensions 스키마로 이동

-- ── search_path 고정 (advisor: function_search_path_mutable)
alter function public.is_minor(date) set search_path = public;
alter function public.age_years(date) set search_path = public;
alter function public.tg_pets_status_guard() set search_path = public;
alter function public.report_tier_for(text) set search_path = public;

-- ── 트리거 함수: RPC 실행권 전면 회수
revoke execute on function public.tg_consents_history() from public, anon, authenticated;
revoke execute on function public.tg_pets_status_guard() from public, anon, authenticated;
revoke execute on function public.tg_pets_status_effects() from public, anon, authenticated;
revoke execute on function public.tg_like_count() from public, anon, authenticated;
revoke execute on function public.tg_comment_count() from public, anon, authenticated;
revoke execute on function public.tg_reports_triage() from public, anon, authenticated;
revoke execute on function public.tg_reports_rate_limit() from public, anon, authenticated;

-- ── 사용자 RPC: 로그인 사용자 전용 (anon·PUBLIC 회수, authenticated 명시 부여)
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.signup_complete(date, text, text, text, jsonb)',
    'public.complete_routine(uuid, uuid, uuid, date, text)',
    'public.undo_routine(uuid)',
    'public.create_pet(text, text, date, numeric, boolean)',
    'public.invite_guardian(uuid, text)',
    'public.accept_invite(text)',
    'public.transfer_pet(uuid, uuid)',
    'public.point_balance()',
    'public.is_guardian(uuid)',
    'public.is_minor(date)',
    'public.age_years(date)',
    'public.report_tier_for(text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;

-- check_rate_limit: 트리거·EF 경유가 정석이나 definer 내부에서 auth.uid() 강제라
-- authenticated 직접 호출도 자해(자기 쿼터 소모)뿐 — 로그인 사용자·service role만 유지
revoke execute on function public.check_rate_limit(text, int, interval, uuid) from public, anon;
grant execute on function public.check_rate_limit(text, int, interval, uuid) to authenticated, service_role;

-- ── 서비스 전용 헬퍼: service role만 (0004 revoke가 0005 재정의로 풀렸던 회귀 복구)
revoke execute on function public.delete_sole_guardian_pets(uuid) from public, anon, authenticated;
grant execute on function public.delete_sole_guardian_pets(uuid) to service_role;
revoke execute on function public.due_notifications(int) from public, anon, authenticated;
grant execute on function public.due_notifications(int) to service_role;

-- ── 운영 안전장치(이벤트 트리거 함수): RPC 노출 제거
--    원격에만 존재(대시보드 안전장치)하므로 조건부 — 로컬·CI fresh DB에는 없다
do $$ begin
  if exists (select 1 from pg_proc
             where proname = 'rls_auto_enable' and pronamespace = 'public'::regnamespace) then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- ── citext를 extensions 스키마로 (advisor: extension_in_public)
--    Supabase 기본 search_path에 extensions가 포함되어 기존 citext 컬럼은 계속 동작한다.
alter extension citext set schema extensions;
