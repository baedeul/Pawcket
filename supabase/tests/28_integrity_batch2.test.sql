-- pgTAP: 서버 무결성 Batch 2 (0039) — 외부 점검 #22 · #32 · #27
--
-- 여기서 고정하는 것:
--   ① timezone: 가입·수정 시 IANA 이름이 아니면 INVALID_TIMEZONE. 트리거를 우회해 깨진 값이
--      있어도 due_notifications는 죽지 않고(UTC 대체) 다른 사용자 행을 돌려준다.
--   ② reports: 클라가 status='actioned'·resolved_at을 넣어도 저장은 open·null (서버 소유).
--   ③ create_post: 게시물+미디어가 한 트랜잭션 — 미디어가 정책에 걸리면 게시물도 없다.
--      미디어 없이도 되고, 보호자가 아니면 정책 위반.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'i1@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'i2@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
  and id not in ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002')
on conflict do nothing;

-- ① 가입 시 timezone 검증
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ select signup_complete((current_date - interval '20 years')::date, 'tz_bad', '타임', 'Mars/Olympus',
       '[{"type":"tos","granted":true},{"type":"privacy","granted":true}]'::jsonb) $$,
  'P0001', 'invalid timezone', '가입: 존재하지 않는 시간대는 INVALID_TIMEZONE');
select lives_ok(
  $$ select signup_complete((current_date - interval '20 years')::date, 'tz_ok', '타임', 'Asia/Seoul',
       '[{"type":"tos","granted":true},{"type":"privacy","granted":true}]'::jsonb) $$,
  '가입: 정상 시간대는 통과');
-- UPDATE 검증은 superuser로 — 작성 당시 profiles_update_own 정책이 자기 테이블을 서브쿼리해
-- authenticated 역할에선 42P17(정책 무한 재귀)이 먼저 났다 (0041에서 수정, authenticated 경로는 pgTAP 30).
-- 트리거는 역할과 무관하게 실행되므로 검증 자체는 여기서 고정된다.
reset role;
select throws_ok(
  $$ update profiles set timezone = '' where user_id = '00000000-0000-0000-0000-000000000001' $$,
  'P0001', 'invalid timezone', '수정: 빈 문자열도 거부');
select lives_ok(
  $$ update profiles set timezone = 'America/New_York' where user_id = '00000000-0000-0000-0000-000000000001' $$,
  '수정: 정상 시간대는 통과');
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 사용자 2도 가입 (정상) + 둘 다 펫·토큰·스케줄
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select signup_complete((current_date - interval '20 years')::date, 'tz_two', '둘', 'Asia/Seoul',
  '[{"type":"tos","granted":true},{"type":"privacy","granted":true}]'::jsonb);
select create_pet('둘펫', 'dog', null, null, null, 'tztwo');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('하나펫', 'cat', null, null, null, 'tzone');

reset role;
insert into push_tokens (user_id, token, platform) values
  ('00000000-0000-0000-0000-000000000001', 'tok-1', 'ios'),
  ('00000000-0000-0000-0000-000000000002', 'tok-2', 'ios');
insert into notification_schedules (pet_id, user_id, category, fire_time)
select id, '00000000-0000-0000-0000-000000000002', 'routine', (now() at time zone 'Asia/Seoul')::time
from pets where handle = 'tztwo';
insert into notification_schedules (pet_id, user_id, category, fire_time)
select id, '00000000-0000-0000-0000-000000000001', 'routine', (now() at time zone 'UTC')::time
from pets where handle = 'tzone';

-- 트리거를 우회해 사용자 1의 timezone을 망가뜨린다 (과거 데이터 재현)
alter table profiles disable trigger profiles_timezone_check;
update profiles set timezone = 'Broken/Zone' where user_id = '00000000-0000-0000-0000-000000000001';
alter table profiles enable trigger profiles_timezone_check;

select lives_ok($$ select * from due_notifications(5) $$, 'due_notifications: 깨진 timezone 행이 있어도 오류 없음');
select is(
  (select count(*)::int from due_notifications(5) where user_id = '00000000-0000-0000-0000-000000000002'),
  1, 'due_notifications: 정상 사용자의 알림은 그대로 산출된다');
select is(
  (select count(*)::int from due_notifications(5) where user_id = '00000000-0000-0000-0000-000000000001'),
  1, 'due_notifications: 깨진 사용자는 UTC로 대체 계산된다 (fire_time을 UTC 현재로 넣었으므로 산출)');
select ok(not is_valid_timezone('Broken/Zone') and is_valid_timezone('Asia/Seoul'), 'is_valid_timezone 판정');

-- ② reports 위조
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
insert into reports (reporter_id, target_type, target_id, reason_code, status, resolved_at)
values ('00000000-0000-0000-0000-000000000001', 'user', '00000000-0000-0000-0000-000000000002',
        'spam', 'actioned', now());
select is(
  (select status || ':' || coalesce(resolved_at::text, 'null') from reports
   where reporter_id = '00000000-0000-0000-0000-000000000001'),
  'open:null', '신고: 클라가 보낸 status/resolved_at은 무시되고 open·null로 저장');

-- ③ create_post 원자성
create temporary table tp as select id from pets where handle = 'tzone';
grant select on tp to authenticated;
select lives_ok(
  $$ select create_post((select id from tp), '사진 글', 'photo', null,
       '{"storage_path":"00000000-0000-0000-0000-000000000001/a.jpg","width":100,"height":80}'::jsonb) $$,
  'create_post: 게시물 + 미디어 정상 생성');
select is(
  (select count(*)::int from post_media pm join posts p on p.id = pm.post_id where p.body = '사진 글'),
  1, 'create_post: 미디어 행이 게시물에 붙어 있다');
select throws_ok(
  $$ select create_post((select id from tp), '남의 경로', 'photo', null,
       '{"storage_path":"00000000-0000-0000-0000-000000000002/b.jpg"}'::jsonb) $$,
  '42501', null, 'create_post: 남의 storage_path는 post_media 정책 위반');
select is(
  (select count(*)::int from posts where body = '남의 경로'),
  0, 'create_post: 미디어가 거부되면 게시물도 남지 않는다 (원자성)');
select lives_ok(
  $$ select create_post((select id from tp), '텍스트만', 'photo', null, null) $$,
  'create_post: 미디어 없는 게시물');
select throws_ok(
  $$ select create_post((select id from pets where handle = 'tztwo'), '남의 펫', 'photo', null, null) $$,
  '42501', null, 'create_post: 보호자가 아닌 펫 명의는 posts 정책 위반');

select * from finish();
rollback;
