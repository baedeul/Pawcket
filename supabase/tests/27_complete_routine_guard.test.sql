-- pgTAP: complete_routine 입력 검증 (0038) — 외부 점검 #13
--
-- 여기서 고정하는 것:
--   ① 남의 펫 루틴 id를 내 펫에 붙이면 FORBIDDEN, 기록·포인트·XP 없음.
--   ② 비활성 루틴은 INVALID_TRANSITION.
--   ③ daily 루틴에 임의 slot_key('daily-2')는 FORBIDDEN — 하루 다회 farming 차단.
--   ④ per_time 루틴은 slots 안의 시각만 허용 ('per_time:08:00' ok, 'per_time:09:00' 거부).
--   ⑤ slot_date는 오늘 ±3일만 (4일 전 거부, 3일 전 허용).
--   ⑥ 정상 경로 유지 + 이미 기록된 멱등키는 루틴을 비활성화한 뒤에도 재전송이 흡수된다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'g1@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'g2@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('내펫', 'dog', null, null, null, 'guardmine');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select create_pet('남의펫', 'cat', null, null, null, 'guardother');

reset role;
create temporary table tp as
  select (select id from pets where handle = 'guardmine') as mine,
         (select id from pets where handle = 'guardother') as other;
grant select on tp to authenticated;
-- 내 펫: daily 루틴(기본) 1개 + per_time 루틴 1개 + 비활성 루틴 1개
insert into pet_routines (id, pet_id, type, slot_scheme, slots, active, sort_order)
values ('27000000-0000-0000-0000-00000000000a', (select mine from tp), 'meal', 'per_time', '["08:00","19:00"]', true, 10),
       ('27000000-0000-0000-0000-00000000000b', (select mine from tp), 'play', 'daily', null, false, 11);
create temporary table tr as
  select (select id from pet_routines where pet_id = (select mine from tp) and slot_scheme = 'daily' and active
          order by sort_order limit 1) as daily_mine,
         (select id from pet_routines where pet_id = (select other from tp) order by sort_order limit 1) as daily_other;
grant select on tr to authenticated;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ① 남의 펫 루틴
select throws_ok(
  $$ select complete_routine('27000000-0000-0000-0000-000000000001', (select mine from tp),
       (select daily_other from tr), current_date, 'daily') $$,
  'P0001', 'routine does not belong to pet', '남의 펫 루틴 id는 거부');
select throws_ok(
  $$ select complete_routine('27000000-0000-0000-0000-000000000002', (select mine from tp),
       '27000000-0000-0000-0000-0000000000ff', current_date, 'daily') $$,
  'P0001', 'routine does not belong to pet', '존재하지 않는 루틴 id도 같은 오류');

-- ② 비활성 루틴
select throws_ok(
  $$ select complete_routine('27000000-0000-0000-0000-000000000003', (select mine from tp),
       '27000000-0000-0000-0000-00000000000b', current_date, 'daily') $$,
  'P0001', 'routine is not active', '비활성 루틴은 거부');

-- ③ daily에 임의 slot_key
select throws_ok(
  $$ select complete_routine('27000000-0000-0000-0000-000000000004', (select mine from tp),
       (select daily_mine from tr), current_date, 'daily-2') $$,
  'P0001', 'slot_key must be daily', 'daily 루틴에 daily 외 slot_key 거부');

-- ④ per_time: slots 밖 시각·형식 오류 거부, 안의 시각 허용
select throws_ok(
  $$ select complete_routine('27000000-0000-0000-0000-000000000005', (select mine from tp),
       '27000000-0000-0000-0000-00000000000a', current_date, 'per_time:09:00') $$,
  'P0001', 'slot_key not in routine slots', 'slots에 없는 시각은 거부');
select throws_ok(
  $$ select complete_routine('27000000-0000-0000-0000-000000000006', (select mine from tp),
       '27000000-0000-0000-0000-00000000000a', current_date, 'daily') $$,
  'P0001', 'slot_key not in routine slots', 'per_time 루틴에 daily는 거부');
select is(
  (select (complete_routine('27000000-0000-0000-0000-000000000007', (select mine from tp),
     '27000000-0000-0000-0000-00000000000a', current_date, 'per_time:08:00'))->>'is_new'),
  'true', 'slots 안의 시각은 허용');

-- ⑤ 날짜 창
select throws_ok(
  $$ select complete_routine('27000000-0000-0000-0000-000000000008', (select mine from tp),
       (select daily_mine from tr), current_date - 4, 'daily') $$,
  'P0001', 'slot_date outside window', '4일 전은 거부');
select throws_ok(
  $$ select complete_routine('27000000-0000-0000-0000-000000000009', (select mine from tp),
       (select daily_mine from tr), current_date + 4, 'daily') $$,
  'P0001', 'slot_date outside window', '4일 뒤도 거부');
select is(
  (select (complete_routine('27000000-0000-0000-0000-00000000000c', (select mine from tp),
     (select daily_mine from tr), current_date - 3, 'daily'))->>'is_new'),
  'true', '3일 전(오프라인 큐 늦은 flush)은 허용');

-- 거부된 시도는 아무것도 남기지 않는다
select is((select count(*)::int from routine_logs), 2, '기록은 허용된 2건뿐');
select is(
  (select count(*)::int from pet_xp_ledger where pet_id = (select mine from tp)),
  2, 'XP 원장도 2건뿐 (거부 경로는 적립 없음)');

-- ⑥ 기록 뒤 루틴 비활성화 → 같은 멱등키 재전송은 검증 전에 흡수
reset role;
update pet_routines set active = false where id = '27000000-0000-0000-0000-00000000000a';
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select (complete_routine('27000000-0000-0000-0000-000000000007', (select mine from tp),
     '27000000-0000-0000-0000-00000000000a', current_date, 'per_time:08:00'))->>'is_new'),
  'false', '비활성화 뒤에도 기존 멱등키 재전송은 흡수(is_new=false)');

select * from finish();
rollback;
