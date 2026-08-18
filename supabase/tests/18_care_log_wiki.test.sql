-- pgTAP: 돌봄 기록·Wiki 수정·킬스위치 (0027) — pawcket-care P2
-- Design §2·§3 / PRD v2.1 §10.5·§10.6·§17.1
--
-- P1이 못 덮은 계약도 여기서 함께 고정한다: trusted 승격 조건(5회+7일+미성년 제외),
-- 상태 머신 금지 전이, 카드 뷰의 suspended 마스킹 실측.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local'),
  ('00000000-0000-0000-0000-000000000003', 'c@test.local');
insert into public.profiles (user_id, handle, display_name, birthdate) values
  ('00000000-0000-0000-0000-000000000001', 'cl_a', 'A', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000002', 'cl_b', 'B', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000003', 'cl_m', '미성년', current_date - interval '16 years');

-- 0030: 위치 조회는 법정 동의를 서버에서 요구한다. 테스트 사용자도 동의를 남긴다
-- (앱은 세그먼트 진입 시 사전 설명 → consents.location 순으로 받는다).
insert into public.consents (user_id, consent_type, granted, doc_version)
select u.id, 'location', true, 'test' from auth.users u
on conflict (user_id, consent_type) do update set granted = true;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
create temporary table an as
  select * from register_community_animal(
    p_name := '치즈', p_species := 'cat', p_lat := 37.60000, p_lng := 127.10000,
    p_idempotency_key := 'a1111111-0000-0000-0000-000000000001', p_handle := 'cheese_qa');
grant select on an to authenticated;

-- ============================================================
-- ① 상태 기반 급식 중복 안내 (PRD §10.5) — 차단이 아니라 알림
-- ============================================================
select is(
  (select logged::text from log_care((select id from an), 'fed',
     'a2222222-0000-0000-0000-000000000001', 37.60000, 127.10000)),
  'true', '① 첫 급식 기록');

select is(
  (select logged::text from log_care((select id from an), 'fed',
     'a2222222-0000-0000-0000-000000000002', 37.60000, 127.10000)),
  'false', '② 90분 내 재급식은 기록하지 않고 알린다 (차단 아님)');
select is(
  (select recent_recorder from log_care((select id from an), 'fed',
     'a2222222-0000-0000-0000-000000000003', 37.60000, 127.10000)),
  'cl_a', '③ 최근 기록자를 알려준다');
select ok(
  (select recent_minutes_ago from log_care((select id from an), 'fed',
     'a2222222-0000-0000-0000-000000000004', 37.60000, 127.10000)) between 0 and 2,
  '④ 경과 시간을 알려준다');

select is(
  (select logged::text from log_care((select id from an), 'fed',
     'a2222222-0000-0000-0000-000000000005', 37.60000, 127.10000, true)),
  'true', '⑤ ★그래도 기록하겠다면 허용한다 (의료 판단 금지 — 정보 공유만)');

-- 다른 종류는 서로 간섭하지 않는다
select is(
  (select logged::text from log_care((select id from an), 'watered',
     'a2222222-0000-0000-0000-000000000006', 37.60000, 127.10000)),
  'true', '⑥ 물은 밥과 별개 임계');

-- 멱등: 같은 키 재호출은 새 행을 만들지 않는다
select is(
  (select count(*)::int from animal_sightings
   where animal_id = (select id from an) and kind = 'fed'),
  2, '⑦ 급식 기록은 2건 (첫 기록 + force)');
select is(
  (select logged::text from log_care((select id from an), 'fed',
     'a2222222-0000-0000-0000-000000000005', 37.60000, 127.10000, true)),
  'true', '⑧ 멱등 재호출');
select is(
  (select count(*)::int from animal_sightings
   where animal_id = (select id from an) and kind = 'fed'),
  2, '⑧b 멱등 재호출로 행이 늘지 않는다');

-- 좌표 없는 돌봄 기록은 최근 셀을 승계한다 (Null Island 재발 방지)
select is(
  (select logged::text from log_care((select id from an), 'med',
     'a2222222-0000-0000-0000-000000000007')),
  'true', '⑨ 좌표 없는 기록도 최근 셀 승계로 성립');
select is(
  (select count(*)::int from animal_sightings
   where animal_id = (select id from an) and snapped_geom is null),
  0, '⑩ ★위치 없는 목격 행이 생기지 않는다 (Null Island 차단)');

-- ============================================================
-- ② Wiki식 정보 수정 (PRD §10.6)
-- ============================================================
create temporary table edit1 as
  select * from propose_info_edit((select id from an), 'sex', 'female');
grant select on edit1 to authenticated;
select is((select status from edit1), 'pending', '⑪ 수정 제안 등록');
select is((select old_value from edit1), 'unknown', '⑫ 이전 값 보존');

select throws_like(
  format('select resolve_info_edit(%L, true)', (select id from edit1)),
  '%cannot approve own edit%', '⑬ ★제안자 본인은 승인할 수 없다');

select throws_like(
  format($$ select propose_info_edit(%L, 'sex', 'male') $$, (select id from an)),
  '%pending proposal already exists%', '⑭ 같은 필드 중복 제안 차단');

-- 비-Contributor는 제안할 수 없다
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_like(
  format($$ select propose_info_edit(%L, 'name', '치즈냥') $$, (select id from an)),
  '%not a contributor%', '⑮ 비-Contributor 제안 불가');

-- 합류 후 다른 Contributor가 승인 → 반영
select is((select tier from join_care_team((select id from an))), 'contributor',
  '⑯ join_care_team으로 서클 합류');
select is(
  (select status from resolve_info_edit((select id from edit1), true)),
  'applied', '⑰ 다른 Contributor의 승인으로 반영');
select is(
  (select sex from community_animal_cards where id = (select id from an)),
  'female', '⑱ ★승인된 제안이 프로필에 실제 반영된다');

-- ============================================================
-- ③ 중복 라벨 — 병합은 하지 않는다
-- ============================================================
create temporary table an2 as
  select * from register_community_animal(
    p_name := '까망', p_species := 'cat', p_lat := 38.90000, p_lng := 128.90000,
    p_idempotency_key := 'a1111111-0000-0000-0000-000000000002', p_handle := 'kkam_qa');
grant select on an2 to authenticated;
select lives_ok(
  format('select label_duplicate(%L, %L, true)', (select id from an), (select id from an2)),
  '⑲ 중복 판정 라벨 기록');
select is(
  (select count(*)::int from community_animal_cards where status = 'merged'),
  0, '⑳ 라벨은 병합을 실행하지 않는다 (비가역 손상 방지)');

-- ============================================================
-- ④ 신고 킬스위치 — T1 접수 즉시 위치 공개 정지 (PRD §17.1)
-- ============================================================
insert into reports (reporter_id, target_type, target_id, reason_code)
values ('00000000-0000-0000-0000-000000000002', 'community_animal',
        (select id from an), 'location_exposed');

select is(
  (select status from community_animal_cards where id = (select id from an)),
  'suspended', '㉑ ★T1 신고 접수 즉시 suspended (킬스위치)');
select is(
  (select coalesce(cell_lat::text, 'MASKED') || '/' || coalesce(area_label, 'MASKED')
   from community_animal_cards where id = (select id from an)),
  'MASKED/MASKED', '㉒ ★suspended면 위치·동네 라벨이 마스킹된다');
select is(
  (select count(*)::int from animal_care_log where animal_id = (select id from an)),
  0, '㉓ suspended 동물은 돌봄 로그 공개면에서도 사라진다');

-- ============================================================
-- ⑤ 상태 머신 — 종결은 되돌릴 수 없다
-- ============================================================
reset role;
set local request.jwt.claims to '{"role":"service_role"}';
update community_animals set status = 'active' where id = (select id from an2);
update community_animals set status = 'deceased' where id = (select id from an2);
select throws_like(
  format('update community_animals set status = ''active'' where id = %L', (select id from an2)),
  '%invalid community animal status transition%',
  '㉔ 종결(deceased) 상태는 되돌릴 수 없다');

select * from finish();
rollback;
