-- pgTAP: 돌봄 알림 care_task (0029) — pawcket-care P5
-- Design §4 / PRD v2.1 §10.3
--
-- 0027이 넣은 'care_task'는 도달 불가였다(pet_id NOT NULL + is_guardian 정책).
-- 여기서 고정하는 것은 "열렸다"가 아니라 "좁게 열렸다"다 —
-- Contributor만, 길동물에만, 살아 있는 아이에만.
-- 0002의 펫 루틴 알림이 그대로인지도 같은 파일에서 본다(정책 재정의는 교체다).
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');
insert into public.profiles (user_id, handle, display_name, birthdate, timezone) values
  ('00000000-0000-0000-0000-000000000001', 'nt_a', 'A', '1990-01-01', 'Asia/Seoul'),
  ('00000000-0000-0000-0000-000000000002', 'nt_b', 'B', '1990-01-01', 'Asia/Seoul');

-- 0030: 위치 조회는 법정 동의를 서버에서 요구한다. 테스트 사용자도 동의를 남긴다
-- (앱은 세그먼트 진입 시 사전 설명 → consents.location 순으로 받는다).
insert into public.consents (user_id, consent_type, granted, doc_version)
select u.id, 'location', true, 'test' from auth.users u
on conflict (user_id, consent_type) do update set granted = true;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
create temporary table an as
  select * from register_community_animal(
    p_name := '알림이', p_species := 'cat', p_lat := 37.70000, p_lng := 127.20000,
    p_idempotency_key := 'b1111111-0000-0000-0000-000000000001', p_handle := 'noti_qa');
grant select on an to authenticated;

create temporary table pt as
  select (create_pet('알림견', 'dog', null, null, null, 'noti_pet')).id as id;
grant select on pt to authenticated;

-- ============================================================
-- ① 주체 XOR — "어느 아이의 알림인지" 답할 수 없는 행을 만들지 못한다
-- ============================================================
-- 체크 제약은 RLS 뒤에 온다. authenticated로 넣으면 42501이 먼저 나서 제약을 못 본다 —
-- 그래서 제약 자체는 소유자 역할로 확인하고, RLS는 ③에서 따로 본다.
reset role;
select throws_ok(
  $$insert into notification_schedules (pet_id, animal_id, user_id, category, fire_time)
    values (null, null, '00000000-0000-0000-0000-000000000001', 'care_task', '09:00')$$,
  '23514', null, '① 주체가 둘 다 비면 거부');

select throws_ok(
  format($$insert into notification_schedules (pet_id, animal_id, user_id, category, fire_time)
           values (%L, %L, '00000000-0000-0000-0000-000000000001', 'care_task', '09:00')$$,
         (select id from pt), (select id from an)),
  '23514', null, '② 주체가 둘 다 차면 거부');

-- ============================================================
-- ② category와 주체의 짝 — 섞이면 due_notifications의 조인이 조용히 빈다
-- ============================================================
select throws_ok(
  format($$insert into notification_schedules (pet_id, user_id, category, fire_time)
           values (%L, '00000000-0000-0000-0000-000000000001', 'care_task', '09:00')$$,
         (select id from pt)),
  '23514', null, '③ care_task를 펫에 걸 수 없다');

select throws_ok(
  format($$insert into notification_schedules (animal_id, user_id, category, fire_time)
           values (%L, '00000000-0000-0000-0000-000000000001', 'routine', '09:00')$$,
         (select id from an)),
  '23514', null, '④ routine을 길동물에 걸 수 없다');

set local role authenticated;

-- ============================================================
-- ③ RLS — Contributor만 건다 (지나가던 사람의 급식 시간은 알림이 아니라 스팸이다)
-- ============================================================
select lives_ok(
  format($$insert into notification_schedules (animal_id, user_id, category, fire_time)
           values (%L, '00000000-0000-0000-0000-000000000001', 'care_task', '09:00')$$,
         (select id from an)),
  '⑤ 등록자(=Contributor)는 돌봄 알림을 건다');

set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok(
  format($$insert into notification_schedules (animal_id, user_id, category, fire_time)
           values (%L, '00000000-0000-0000-0000-000000000002', 'care_task', '10:00')$$,
         (select id from an)),
  '42501', null, '⑥ Contributor가 아니면 걸 수 없다');

select is(
  (select count(*)::int from notification_schedules where animal_id = (select id from an)),
  0, '⑦ 남의 돌봄 알림은 보이지도 않는다');

-- ============================================================
-- ④ 펫 루틴 알림 무회귀 — 정책 재정의는 교체다
-- ============================================================
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  format($$insert into notification_schedules (pet_id, user_id, category, fire_time)
           values (%L, '00000000-0000-0000-0000-000000000001', 'routine', '08:00')$$,
         (select id from pt)),
  '⑧ 보호자의 펫 루틴 알림은 그대로 동작한다');

set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok(
  format($$insert into notification_schedules (pet_id, user_id, category, fire_time)
           values (%L, '00000000-0000-0000-0000-000000000002', 'routine', '08:00')$$,
         (select id from pt)),
  '42501', null, '⑨ 남의 펫에는 여전히 걸 수 없다');

-- ============================================================
-- ⑤ due_notifications — 발송 대상 산출
-- ============================================================
-- reset은 GUC를 빈 문자열로 만든다 — 상태 가드의 current_setting(...)::jsonb가
-- ''에서 터지므로 유효한 claims를 명시한다(운영 경로는 PostgREST가 항상 채운다).
reset role;
set local request.jwt.claims to '{"role":"service_role"}';
insert into public.push_tokens (user_id, token, platform)
values ('00000000-0000-0000-0000-000000000001', 'tok-a', 'ios');

-- 지금 시각으로 맞춰 창 안에 들어오게 한다
update notification_schedules
   set fire_time = (now() at time zone 'Asia/Seoul')::time
 where user_id = '00000000-0000-0000-0000-000000000001';

select is(
  (select count(*)::int from due_notifications(5) where category = 'care_task'),
  1, '⑩ 길동물 돌봄 알림이 발송 대상에 잡힌다');
select is(
  (select pet_name from due_notifications(5) where category = 'care_task'),
  '알림이', '⑪ 이름은 길동물 이름으로 채워진다');
select is(
  (select count(*)::int from due_notifications(5) where category = 'routine'),
  1, '⑫ 펫 루틴 알림도 함께 잡힌다 (무회귀)');

-- ============================================================
-- ⑤-1 별명 우선 분기 (0031/0032) — "수신자 별명 > 공용 이름"
-- ============================================================
-- 등록자 본인(user 1)이 이 길동물의 caretaker이므로 자기 별명을 남길 수 있다.
-- register_community_animal(0032)이 등록 시 p_name으로 이미 별명 행을 심어 두므로
-- 여기서는 "다른 별명으로 갱신"해 공용 이름과 값이 갈리게 만든다 — upsert.
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
insert into public.animal_aliases (user_id, animal_id, alias)
values ('00000000-0000-0000-0000-000000000001', (select id from an), '알림이별명')
on conflict (user_id, animal_id) do update set alias = excluded.alias;

reset role;
set local request.jwt.claims to '{"role":"service_role"}';
select is(
  (select pet_name from due_notifications(5) where category = 'care_task'),
  '알림이별명', '⑫-1 별명이 있으면 due_notifications가 공용 이름 대신 별명을 채운다');

delete from public.animal_aliases
 where user_id = '00000000-0000-0000-0000-000000000001' and animal_id = (select id from an);

-- 0032부터 community_animals.name은 handle과 같다(공용 이름 = handle) —
-- 별명이 사라지면 그 값으로 되돌아간다.
select is(
  (select pet_name from due_notifications(5) where category = 'care_task'),
  'noti_qa', '⑫-2 별명을 지우면 공용 이름(handle)으로 되돌아간다 (coalesce 폴백)');

-- ============================================================
-- ⑥ 상태 전환 — 정지·종결된 아이에게 "밥 줄 시간"을 보내지 않는다
-- ============================================================
update public.community_animals set status = 'suspended' where id = (select id from an);

select is(
  (select active::text from notification_schedules where animal_id = (select id from an)),
  'false', '⑬ suspended 전환이 돌봄 알림을 끈다 (되살아나지 않게 플래그로)');
select is(
  (select count(*)::int from due_notifications(5) where category = 'care_task'),
  0, '⑭ 발송 대상에서도 빠진다');

select * from finish();
rollback;
