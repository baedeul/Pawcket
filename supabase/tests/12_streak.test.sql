-- pgTAP: get_streak 4대 시나리오 (0016) — 연속·오늘 유예·공백 리셋·가족 완료 (Design v2.0 §8.2)
-- 날짜는 전부 호출자 타임존(Asia/Seoul) 기준으로 계산한다 — get_streak의 기준과 동일.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');

-- A 프로필(타임존 결정) + 펫 + B를 가족으로
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select signup_complete((current_date - interval '20 years')::date, 'streak_a', '스트릭', 'Asia/Seoul',
  '[{"type":"tos","granted":true},{"type":"privacy","granted":true}]'::jsonb);
select create_pet('스트릭이', 'dog', null, null, null, 'streak_pet');

reset role;
create temporary table tp as select id from pets where handle = 'streak_pet';
create temporary table tr as
  select pr.id from pet_routines pr where pr.pet_id = (select id from tp) order by sort_order;
insert into pet_guardians (pet_id, user_id, role)
select id, '00000000-0000-0000-0000-000000000002', 'family' from tp;
grant select on tp, tr to authenticated;

-- 서울 기준 '오늘' (get_streak 내부 계산과 동일 식)
create temporary table today as select (now() at time zone 'Asia/Seoul')::date as d;
grant select on today to authenticated;

-- 로그 직접 삽입 헬퍼: 루틴을 날짜별로 하나씩 (슬롯 유니크 준수 — 같은 날 다른 루틴 사용 무관)
-- ① 어제+오늘 완료 → 2
insert into routine_logs (idempotency_key, pet_id, routine_id, slot_date, completed_by)
select gen_random_uuid(), (select id from tp), (select id from tr limit 1),
       (select d from today) - 1, '00000000-0000-0000-0000-000000000001';
insert into routine_logs (idempotency_key, pet_id, routine_id, slot_date, completed_by)
select gen_random_uuid(), (select id from tp), (select id from tr limit 1),
       (select d from today), '00000000-0000-0000-0000-000000000001';

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(get_streak((select id from tp)), 2, '① 어제+오늘 → 2');

-- ② 오늘 기록 삭제 → 어제까지의 연속으로 유예 (오늘 미완료가 스트릭을 끊지 않는다)
reset role;
delete from routine_logs where slot_date = (select d from today);
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(get_streak((select id from tp)), 1, '② 오늘 미완료 → 어제까지 1 (유예)');

-- ③ 공백 리셋: 그제 비우고 3일 전 기록 추가 + 오늘 기록 → 오늘만 1
reset role;
insert into routine_logs (idempotency_key, pet_id, routine_id, slot_date, completed_by)
select gen_random_uuid(), (select id from tp), (select id from tr limit 1),
       (select d from today) - 3, '00000000-0000-0000-0000-000000000001';
insert into routine_logs (idempotency_key, pet_id, routine_id, slot_date, completed_by)
select gen_random_uuid(), (select id from tp), (select id from tr offset 1 limit 1),
       (select d from today), '00000000-0000-0000-0000-000000000001';
-- 현재 로그: 3일 전, 어제, 오늘 → 어제-오늘 연속 2 (그제 공백이 3일 전을 끊는다)
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(get_streak((select id from tp)), 2, '③ 공백은 그 이전 기록을 끊는다 (어제+오늘=2)');

-- ④ 가족(B) 완료로도 유지 — 스트릭은 펫 단위 (PRD §13.3)
reset role;
delete from routine_logs;
insert into routine_logs (idempotency_key, pet_id, routine_id, slot_date, completed_by)
select gen_random_uuid(), (select id from tp), (select id from tr limit 1),
       (select d from today) - 1, '00000000-0000-0000-0000-000000000001';
insert into routine_logs (idempotency_key, pet_id, routine_id, slot_date, completed_by)
select gen_random_uuid(), (select id from tp), (select id from tr limit 1),
       (select d from today), '00000000-0000-0000-0000-000000000002';  -- B가 완료
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(get_streak((select id from tp)), 2, '④ 가족이 완료해도 유지 (펫 단위)');

-- ⑤ B(가족) 시점에서도 같은 값 — 타임존은 각자 프로필 기준이나 같은 가구 가정 (0002 전제)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is(get_streak((select id from tp)), 2, '⑤ 가족 시점 동일 값');

-- ⑥ 기록 없는 펫 → 0
reset role;
delete from routine_logs;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(get_streak((select id from tp)), 0, '⑥ 기록 없음 → 0');

select * from finish();
rollback;
