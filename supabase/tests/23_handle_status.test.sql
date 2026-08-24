-- pgTAP: handle_status(0034) — 네임스페이스별 가용성 + 추천안, signup_complete 원문 차단
--
-- 여기서 고정하는 것:
--   ① scope='profile'은 profiles를 본다 — 프로필 힌트가 펫 네임스페이스를 보던 갭(C-25 후속)의 교정.
--   ② scope='pet'은 pets·community_animals 공유 네임스페이스를 본다 (check_handle과 동일 의미).
--   ③ 중복이면 추천안을 최대 3개, 전부 형식 유효 + 같은 scope에서 가용인 것만 준다.
--   ④ signup_complete는 중복 핸들에서 Postgres 원문 대신 HANDLE_TAKEN 힌트를 낸다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'hs-a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'hs-b@test.local');
insert into public.profiles (user_id, handle, display_name, birthdate) values
  ('00000000-0000-0000-0000-000000000001', 'hs_taken', 'A', '1990-01-01');

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ① 형식 위반
select is(
  (handle_status('한글안됨', 'profile'))->>'valid', 'false',
  '① 형식 위반은 valid=false');

-- ② profile scope — 가용
select is(
  (handle_status('hs_free_xyz', 'profile'))->>'available', 'true',
  '② 미사용 프로필 핸들은 available=true');

-- ③ profile scope — 중복 (profiles를 본다)
select is(
  (handle_status('hs_taken', 'profile'))->>'available', 'false',
  '③ 이미 쓰는 프로필 핸들은 available=false — 프로필 네임스페이스를 본다');

-- ④ 추천안: 1개 이상, 3개 이하
select cmp_ok(
  jsonb_array_length((handle_status('hs_taken', 'profile'))->'suggestions'), '>=', 1,
  '④ 중복이면 추천안을 준다');
select cmp_ok(
  jsonb_array_length((handle_status('hs_taken', 'profile'))->'suggestions'), '<=', 3,
  '⑤ 추천안은 최대 3개');

-- ⑥ 추천안은 전부 형식 유효 + 프로필 네임스페이스에서 가용
select is(
  (select bool_and(s ~ '^[a-z0-9_.]{3,30}$'
                   and not exists (select 1 from profiles p where p.handle = s::extensions.citext))
     from jsonb_array_elements_text((handle_status('hs_taken', 'profile'))->'suggestions') as t(s)),
  true, '⑥ 추천안은 전부 형식 유효 + 미사용');

-- ⑦ pet scope — 공식 시드 펫 핸들(0020 pawcket_daily)은 중복, 프로필 핸들은 pet scope에서 가용
select is(
  (handle_status('pawcket_daily', 'pet'))->>'available', 'false',
  '⑦ 시드 펫 핸들은 pet scope에서 중복');
select is(
  (handle_status('hs_taken', 'pet'))->>'available', 'true',
  '⑧ 프로필 핸들은 pet scope와 별개 네임스페이스다');

-- ⑨ signup_complete 중복 핸들 → HANDLE_TAKEN 힌트 (원문 duplicate key 노출 금지)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_like(
  $$ select signup_complete('1990-01-01'::date, 'hs_taken', 'B', 'Asia/Seoul',
       '[{"type":"tos","granted":true},{"type":"privacy","granted":true}]'::jsonb) $$,
  '%handle taken%',
  '⑨ 중복 핸들은 HANDLE_TAKEN으로 변환된다 (unique 원문 아님)');

-- ⑩ 형식 위반도 서버에서 걸린다
select throws_like(
  $$ select signup_complete('1990-01-01'::date, 'BAD HANDLE!', 'B', 'Asia/Seoul',
       '[{"type":"tos","granted":true},{"type":"privacy","granted":true}]'::jsonb) $$,
  '%invalid handle format%',
  '⑩ 형식 위반 핸들은 insert 전에 거른다');

select * from finish();
rollback;
