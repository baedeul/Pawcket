-- pgTAP: profiles UPDATE 정책 재귀 제거 (0041)
--
--   ① authenticated 본인 UPDATE(display_name·timezone)가 42P17 없이 통과한다.
--   ② birthdate 변경은 트리거가 거부한다 (P0001 'birthdate is immutable').
--   ③ 남의 행은 USING에 걸려 0행 갱신, user_id 바꿔치기는 WITH CHECK 위반(42501).
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'p1@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'p2@test.local');
insert into public.profiles (user_id, handle, display_name, birthdate, timezone) values
  ('00000000-0000-0000-0000-000000000001', 'pu_a', 'A', '1990-01-01', 'Asia/Seoul'),
  ('00000000-0000-0000-0000-000000000002', 'pu_b', 'B', '1990-01-01', 'Asia/Seoul');

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ①
select lives_ok(
  $$ update profiles set display_name = 'A2' where user_id = '00000000-0000-0000-0000-000000000001' $$,
  '① display_name 변경 통과 (재귀 없음)');
select is((select display_name from profiles where user_id = '00000000-0000-0000-0000-000000000001'), 'A2', '① 값 반영');
select lives_ok(
  $$ update profiles set timezone = 'America/New_York' where user_id = '00000000-0000-0000-0000-000000000001' $$,
  '① timezone 변경도 통과 (0039 트리거와 공존)');

-- ②
select throws_ok(
  $$ update profiles set birthdate = '2015-01-01' where user_id = '00000000-0000-0000-0000-000000000001' $$,
  'P0001', 'birthdate is immutable', '② 생년월일 변경 거부');
select is((select birthdate::text from profiles where user_id = '00000000-0000-0000-0000-000000000001'), '1990-01-01', '② 값 불변');

-- ③
update profiles set display_name = 'hacked' where user_id = '00000000-0000-0000-0000-000000000002';
reset role;
select is((select display_name from profiles where user_id = '00000000-0000-0000-0000-000000000002'), 'B', '③ 남의 행은 USING에 걸려 갱신되지 않는다');
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ update profiles set user_id = '00000000-0000-0000-0000-000000000002' where user_id = '00000000-0000-0000-0000-000000000001' $$,
  '42501', null, '③ user_id 바꿔치기는 WITH CHECK 위반');

select * from finish();
rollback;
