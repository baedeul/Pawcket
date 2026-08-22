-- pgTAP: Community Animal Network 스키마 코어 (0026) — pawcket-care P1
-- Design §1~2 / PRD v2.1 §9.2·§10·§12.1
--
-- 이 파일의 1순위는 위치 유출 차단이다: 원좌표가 일반 조회면에 존재하지 않는다는 것을
-- "0건"이 아니라 "권한 거부"로 증명한다 (테이블 grant 자체를 하지 않았으므로).
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local'),
  ('00000000-0000-0000-0000-000000000003', 'c@test.local'),
  ('00000000-0000-0000-0000-000000000004', 'd@test.local');   -- reg와 무관한 외부인
insert into public.profiles (user_id, handle, display_name, birthdate) values
  ('00000000-0000-0000-0000-000000000001', 'ca_a', 'A', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000002', 'ca_b', 'B', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000003', 'ca_c', 'C', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000004', 'ca_d', 'D', '1990-01-01');

-- is_guardian 비간섭 기준선 (설계 원칙 ① — 길동물 작업이 펫 축을 건드리면 안 된다)
create temporary table baseline as
  select (select count(*) from pets) as pets_n,
         (select count(*) from pet_guardians) as guardians_n;
grant select on baseline to authenticated;

-- 기존 펫 1마리 (handle 교차 검사·posts 회귀용)
-- 0030: 위치 조회는 법정 동의를 서버에서 요구한다. 테스트 사용자도 동의를 남긴다
-- (앱은 세그먼트 진입 시 사전 설명 → consents.location 순으로 받는다).
insert into public.consents (user_id, consent_type, granted, doc_version)
select u.id, 'location', true, 'test' from auth.users u
on conflict (user_id, consent_type) do update set granted = true;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('초코', 'dog', null, null, null, 'ca_choco');

-- ============================================================
-- ① 등록 — 첫 목격·좌표 분리·Contributor 자동 등재
-- ============================================================
create temporary table reg as
  select * from register_community_animal(
    p_name := '삼색이', p_species := 'cat',
    p_lat := 37.50100, p_lng := 127.00100,
    p_idempotency_key := '11111111-0000-0000-0000-000000000001',
    p_handle := 'samsek_qa', p_features_text := '삼색 무늬');
grant select on reg to authenticated;

select is((select handle::text from reg), 'samsek_qa', '① 프로필 생성 — handle');
select is((select status from reg), 'active', '② 초기 상태 active');
select is(
  (select count(*)::int from animal_sightings s where s.animal_id = (select id from reg)),
  1, '③ 첫 목격 기록 1건');

-- 스냅: 저장값은 원좌표가 아니며, 다시 스냅해도 불변(격자 위 = 재랜덤화 없음)
select ok(
  not extensions.ST_Equals(
    (select snapped_geom from animal_sightings where animal_id = (select id from reg)),
    extensions.ST_SetSRID(extensions.ST_Point(127.00100, 37.50100), 4326)),
  '④ 저장된 위치는 원좌표가 아니다 (셀 스냅)');
select ok(
  extensions.ST_Equals(
    (select snapped_geom from animal_sightings where animal_id = (select id from reg)),
    public.snap_to_cell((select snapped_geom from animal_sightings
                         where animal_id = (select id from reg)))),
  '⑤ 스냅 멱등 — 조회마다 흔들리지 않는다 (재랜덤화 금지)');

select is(
  (select tier from animal_contributors
   where animal_id = (select id from reg) and user_id = '00000000-0000-0000-0000-000000000001'),
  'contributor', '⑥ 등록자 Contributor 자동 등재 (owner 아님)');
select is(
  (select contributor_count || '/' || sighting_count from community_animal_cards
   where id = (select id from reg)),
  '1/1', '⑦ 카운터 트리거 (contributor/sighting)');
select isnt(
  (select last_seen_at from community_animal_cards where id = (select id from reg)),
  null, '⑧ last_seen_at 갱신');

-- ============================================================
-- ② 위치 3계층 — 유출 차단의 핵심
-- ============================================================
select throws_ok(
  'select * from public.animal_sighting_coords',
  '42501',
  null,
  '⑨ ★일반 사용자는 원좌표 테이블에 접근 자체가 불가 (grant 없음)');

-- 타인은 목격 행 자체가 안 보이므로(㉚) id를 미리 확보해 둔다
create temporary table sid as
  select id from animal_sightings where animal_id = (select id from reg) limit 1;
grant select on sid to authenticated;

select is(
  (select round(lat::numeric, 5) || ',' || round(lng::numeric, 5)
   from get_sighting_coords((select id from sid))),
  '37.50100,127.00100',
  '⑩ 계층 2 — 본인 기록의 정확 좌표는 볼 수 있다');

set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
select throws_like(
  format('select * from get_sighting_coords(%L)', (select id from sid)),
  '%precise location is restricted%',
  '⑪ 계층 1 — 타인은 정확 좌표 거부');

reset role;
update animal_contributors set tier = 'trusted'
where animal_id = (select id from reg) and user_id = '00000000-0000-0000-0000-000000000001';
insert into animal_contributors (animal_id, user_id, tier)
values ((select id from reg), '00000000-0000-0000-0000-000000000003', 'trusted');
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
select is(
  (select count(*)::int from get_sighting_coords((select id from sid))),
  1, '⑫ 계층 3 — 신뢰 Contributor는 접근 가능');

-- ============================================================
-- ③ 사전 중복 비교 강제 (PRD §10.1)
-- ============================================================
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is(
  (select count(*)::int from find_nearby_animal_candidates(37.50150, 127.00110, 'cat', 1000)),
  1, '⑬ 근처 후보 조회 — 등록된 동물이 후보로 뜬다');

select throws_like(
  $$ select register_community_animal(
       p_name := '까망이', p_species := 'cat', p_lat := 37.50150, p_lng := 127.00110,
       p_idempotency_key := '11111111-0000-0000-0000-000000000002') $$,
  '%candidates must be reviewed%',
  '⑭ ★후보 미검토 등록 거부 (중복 프로필 방지)');

create temporary table reg2 as
  select * from register_community_animal(
    p_name := '까망이', p_species := 'cat', p_lat := 37.50150, p_lng := 127.00110,
    p_idempotency_key := '11111111-0000-0000-0000-000000000002',
    p_reviewed_ids := array[(select id from reg)], p_handle := 'kkamang_qa');
grant select on reg2 to authenticated;
-- 0032: 공용 이름은 handle과 같다. 적은 이름('까망이')은 등록자의 개인 별명으로 들어간다.
select is((select name from reg2), 'kkamang_qa', '⑮ 후보 검토 후 등록 성공 — 공용 이름 = handle');
select is(
  (select label from duplicate_candidates
   where labeled_by = '00000000-0000-0000-0000-000000000002'),
  'different', '⑯ 검토 결과가 라벨로 축적 (자동 병합 없음)');
select is(
  (select count(*)::int from community_animal_cards where status = 'merged'),
  0, '⑰ 자동 병합은 일어나지 않는다');

-- 강아지는 지자체 신고 안내가 필수 단계 (v1.1 §10.6)
select throws_like(
  $$ select register_community_animal(
       p_name := '누렁이', p_species := 'dog', p_lat := 38.10000, p_lng := 128.10000,
       p_idempotency_key := '11111111-0000-0000-0000-000000000003') $$,
  '%dog report acknowledgement%',
  '⑱ 강아지 등록은 신고 안내 확인 없이 불가');

-- handle은 pets 네임스페이스와도 충돌하면 안 된다
select throws_like(
  $$ select register_community_animal(
       p_name := '중복', p_species := 'cat', p_lat := 38.20000, p_lng := 128.20000,
       p_idempotency_key := '11111111-0000-0000-0000-000000000004',
       p_handle := 'ca_choco') $$,
  '%handle taken%',
  '⑲ handle 이중 네임스페이스 검사 (pets와 교차)');

-- 멱등: 같은 키 재호출은 새 프로필을 만들지 않는다
select is(
  (select id from register_community_animal(
     p_name := '까망이', p_species := 'cat', p_lat := 37.50150, p_lng := 127.00110,
     p_idempotency_key := '11111111-0000-0000-0000-000000000002',
     p_reviewed_ids := array[(select id from reg)])),
  (select id from reg2), '⑳ 등록 멱등 (오프라인 재전송)');

-- ============================================================
-- ④ confirm_sighting — "이 아이 맞아요"
-- ============================================================
select is(
  (select count(*)::int from confirm_sighting(
     (select id from reg), array['sighted','fed','watered'],
     37.50120, 127.00105, '22222222-0000-0000-0000-000000000001')),
  3, '㉑ 목격+밥+물을 단일 호출로 기록');

select is(
  (select count(*)::int from confirm_sighting(
     (select id from reg), array['sighted','fed','watered'],
     37.50120, 127.00105, '22222222-0000-0000-0000-000000000001')),
  3, '㉒ 재호출 멱등 — 같은 3행을 반환');
select is(
  (select count(*)::int from animal_sightings where animal_id = (select id from reg)),
  4, '㉓ 멱등 재호출로 행이 늘지 않는다 (1 + 3)');

reset role;
set local request.jwt.claims to '{"role":"service_role"}';   -- 운영 경로 (킬스위치)
update community_animals set status = 'suspended' where id = (select id from reg2);
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_like(
  format($$ select * from confirm_sighting(%L, array['sighted'], 37.5, 127.0,
            '22222222-0000-0000-0000-000000000009') $$, (select id from reg2)),
  '%suspended%', '㉔ suspended 동물에는 기록 불가 (킬스위치)');

-- 일반 사용자는 상태를 직접 바꿀 수 없다 (UPDATE 정책 부재 → RLS가 조용히 0행 처리).
-- 예외가 아니라 "반영되지 않음"이 계약이므로 결과 상태로 검증한다.
select throws_ok(
  'update community_animals set status = ''rescued''', '42501', null,
  '㉕ 일반 사용자는 상태를 직접 변경할 수 없다 (base table 폐쇄 — RPC/운영 경로만)');
select is(
  (select status from community_animal_cards where id = (select id from reg)),
  'active', '㉕b 상태 불변 확인');

-- ============================================================
-- ⑤ 기존 축 무회귀 — 설계 원칙 ①·③
-- ============================================================
-- 기준선은 필터 없는 권한으로 셌으므로 비교도 같은 권한에서 해야 한다
-- (authenticated로 세면 pets_select_guardian RLS가 걸려 delta가 음수로 나온다)
reset role;
set local request.jwt.claims to '{"role":"service_role"}';
select is(
  (select (select count(*) from pets) - pets_n || '/' ||
          (select count(*) from pet_guardians) - guardians_n from baseline),
  '1/1', '㉖ 길동물 작업은 pets·pet_guardians를 건드리지 않는다 (create_pet 1건만 증가)');

-- backfill의 요지는 "community_animal 주체가 없다"가 아니다 — 그 주체가 실제로 생기는
-- 순간(일상 게시) 그 단언은 거짓이 되고, 기능이 동작할수록 테스트가 깨진다(실행으로 확인).
-- 봐야 하는 것은 두 주체가 각자의 규약을 지키는지다: 펫 글은 subject_id가 author_pet_id와
-- 같고, 길동물 글은 author_pet_id를 갖지 않는다.
select is(
  (select count(*)::int from posts
   where subject_type = 'pet'
     and (author_pet_id is null or subject_id is distinct from author_pet_id)),
  0, '㉗ posts backfill 정합 — 펫 주체 글은 subject_id = author_pet_id');

select is(
  (select count(*)::int from posts
   where subject_type = 'community_animal' and author_pet_id is not null),
  0, '㉗-2 길동물 주체 글에는 author_pet_id가 없다');

-- 길동물 게시물은 posts에 저장되지만 For You에는 나오지 않는다 (V2에서 개방)
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
create temporary table animal_post as
  select * from create_animal_post(
    (select id from reg), '햇볕 쬐고 있던 삼색이',
    '33333333-0000-0000-0000-000000000001', 37.50120, 127.00105);
select is(
  (select count(*)::int from for_you_feed(null, null, 50, 0)
   where id = (select id from animal_post)),
  0, '㉘ ★길동물 게시물은 For You에서 제외 (subject_type 필터)');


-- ============================================================
-- ⑥ 적대적 검증이 잡은 결함들의 회귀 가드
-- ============================================================

-- base table 공개면 차단: 뷰가 유일한 조회면이다 (킬스위치 마스킹 우회 차단)
select throws_ok('select * from public.community_animals', '42501', null,
  '㉙ community_animals base table 직접 조회 불가 (뷰가 유일 조회면)');

-- 기록자 × 위치 × 시각 결합 차단 — 서클 밖에서는 목격 행이 보이지 않는다
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(
  (select count(*)::int from animal_sightings where animal_id = (select id from reg)),
  0, '㉚ ★비-contributor는 목격 행(기록자×위치×시각)을 볼 수 없다');
select ok(
  (select count(*) from animal_care_log where animal_id = (select id from reg)) > 0,
  '㉛ 돌봄 로그는 공개된다 — 단 위치 컬럼이 없다 (결합만 차단)');
select is(
  (select count(*)::int from information_schema.columns
   where table_name = 'animal_care_log' and column_name in ('snapped_geom','user_id')),
  0, '㉜ animal_care_log에는 위치·기록자 id 컬럼이 없다');

-- Null Island: 좌표 없는 일상 게시물이 위치 집계를 오염시키지 않는다
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
create temporary table cell_before as
  select cell_lat, cell_lng, radius_bucket from community_animal_cards where id = (select id from reg);
select create_animal_post((select id from reg), '위치 없는 일상',
                          '44444444-0000-0000-0000-000000000001');
select is(
  (select cell_lat || '/' || cell_lng || '/' || radius_bucket
   from community_animal_cards where id = (select id from reg)),
  (select cell_lat || '/' || cell_lng || '/' || radius_bucket from cell_before),
  '㉝ ★좌표 없는 일상 글이 카드 셀·반경을 바꾸지 않는다 (Null Island 차단)');
select is(
  (select count(*)::int from find_nearby_animal_candidates(37.50100, 127.00100, 'cat', 1000)
   where animal_id = (select id from reg)),
  1, '㉞ ★좌표 없는 글 이후에도 동물이 근처 검색에 남는다 (중복 검토 게이트 보존)');

-- posts 주체 불변 — UPDATE 한 번으로 For You 제외·is_caretaker 게이트를 우회할 수 없다
-- 진짜 공격 벡터: 내 펫 게시물을 길동물 주체로 바꿔 is_caretaker 게이트를 우회하는 것
insert into posts (actor_user_id, author_pet_id, body, kind)
select '00000000-0000-0000-0000-000000000001', p.id, '내 펫 글', 'photo'
from pets p where p.handle = 'ca_choco';
select throws_like(
  format('update posts set subject_type = %L, subject_id = %L where id = %L',
         'community_animal', (select id from reg),
         (select id from posts where body = '내 펫 글')),
  '%immutable%', '㉟ ★게시물 주체는 변경 불가 (For You 제외·is_caretaker 우회 차단)');

-- create_animal_post 인가 게이트
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000004","role":"authenticated"}';
select throws_like(
  format($$ select create_animal_post(%L, '남의 동물 글', '44444444-0000-0000-0000-000000000009') $$,
         (select id from reg)),
  '%not a contributor%', '㊱ 비-Contributor는 길동물 게시 불가');

-- 남의 중복 판정은 보이지 않는다 (편향 방지)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select count(*)::int from duplicate_candidates),
  0, '㊲ 남의 중복 판정은 보이지 않는다 (편향 방지 RLS)');

select * from finish();
rollback;
