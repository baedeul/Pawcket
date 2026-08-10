-- Pawcket migration 0009: 테이블 레벨 GRANT (pgTAP 실전 검증에서 발견 — Act-4)
-- Supabase 권한 모델: 테이블 GRANT는 허용, 행 접근은 RLS가 통제.
-- 쓰기 제한 테이블(routine_logs·point_transactions·pets INSERT·pet_guardians)은
-- 해당 RLS 정책이 없으므로 GRANT가 있어도 직접 쓰기가 차단된다 (RPC 전용 유지).

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- 이후 생성되는 객체에도 동일 적용
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;

-- 방어적 격리: 민감 테이블은 클라이언트 롤에서 명시 회수 (RLS 무정책 + 무권한 이중 차단)
revoke all on public.apple_oauth_tokens from authenticated, anon;
revoke all on public.consents_history from anon;
-- anon은 기본적으로 아무 GRANT도 받지 않는다 (로그인 필수 앱 — Design §7)
