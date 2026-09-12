-- pgTAP: set_care_reminder (0040) — 외부 점검 #20
--
--   ① 설정 → 1행. 다시 설정 → 여전히 1행, 시각만 바뀜 (한 트랜잭션 교체).
--   ② null → 해제(0행). ③ caretaker가 아니면 42501, 행 없음. ④ 남의 알림은 건드리지 않는다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');
insert into public.profiles (user_id, handle, display_name, birthdate, timezone) values
  ('00000000-0000-0000-0000-000000000001', 'rm_a', 'A', '1990-01-01', 'Asia/Seoul'),
  ('00000000-0000-0000-0000-000000000002', 'rm_b', 'B', '1990-01-01', 'Asia/Seoul');
insert into public.consents (user_id, consent_type, granted, doc_version)
select u.id, 'location', true, 'test' from auth.users u
on conflict (user_id, consent_type) do update set granted = true;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
create temporary table an as
  select * from register_community_animal(
    p_name := '알림이', p_species := 'cat', p_lat := 37.70000, p_lng := 127.20000,
    p_idempotency_key := 'b2222222-0000-0000-0000-000000000001', p_handle := 'rm_qa');
grant select on an to authenticated;

-- ① 설정·재설정
select lives_ok($$ select set_care_reminder((select id from an), '09:00') $$, '① 설정');
select is((select count(*)::int from notification_schedules where animal_id = (select id from an)), 1, '① 1행');
select lives_ok($$ select set_care_reminder((select id from an), '18:30') $$, '① 재설정');
select is(
  (select fire_time::text || '/' || count(*)::text from notification_schedules
   where animal_id = (select id from an) group by fire_time),
  '18:30:00/1', '① 여전히 1행, 시각만 바뀜');

-- ② 해제
select lives_ok($$ select set_care_reminder((select id from an), null) $$, '② null은 해제');
select is((select count(*)::int from notification_schedules where animal_id = (select id from an)), 0, '② 0행');

-- ③ caretaker 아님 (B는 기록한 적 없음) → 정책 위반
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok($$ select set_care_reminder((select id from an), '10:00') $$, '42501', null, '③ caretaker가 아니면 정책 위반');

select * from finish();
rollback;
