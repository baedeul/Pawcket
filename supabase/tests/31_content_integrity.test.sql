-- pgTAP: 콘텐츠 무결성 (0043) — 외부 점검 #1·#2·#3·#4·#5
--
--   ① 작성자가 like_count를 바꾸면 거부, 좋아요 INSERT 경로는 카운터가 정상 증가 (#1)
--   ② hidden_pending 글을 작성자가 published로 되돌리면 거부, 삭제는 허용, featured 변경 거부 (#2)
--   ③ A가 B를 차단하면 B 세션에서 A의 글이 0행, B의 댓글·좋아요 INSERT는 정책 위반 (#3)
--   ④ 프로필 없는 세션의 create_pet은 CONSENT_REQUIRED (#4)
--   ⑤ suspended 동물의 원좌표는 본인·trusted도 못 본다 (#5)
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local'),
  ('00000000-0000-0000-0000-000000000003', 'noprofile@test.local');
insert into public.profiles (user_id, handle, display_name, birthdate) values
  ('00000000-0000-0000-0000-000000000001', 'ci_a', 'A', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000002', 'ci_b', 'B', '1990-01-01');
insert into public.consents (user_id, consent_type, granted, doc_version)
values ('00000000-0000-0000-0000-000000000001', 'location', true, 'test');

-- ④ 프로필 없는 세션
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
select throws_ok(
  $$ select create_pet('유령', 'dog') $$,
  'P0001', 'profile required', '④ 가입 미완 세션의 create_pet은 거부(CONSENT_REQUIRED)');

-- A·B 펫 + A 게시물
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('에이', 'dog', null, null, null, 'ci_pet_a');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select create_pet('비', 'cat', null, null, null, 'ci_pet_b');
reset role;
create temporary table tp as
  select (select id from pets where handle = 'ci_pet_a') as a, (select id from pets where handle = 'ci_pet_b') as b;
grant select on tp to authenticated;
insert into posts (id, actor_user_id, author_pet_id, body)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', (select a from tp), 'A의 글');

-- ① 카운터
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ update posts set like_count = -1 where id = 'c1000000-0000-0000-0000-000000000001' $$,
  'P0001', 'counters are server-owned', '① 작성자의 like_count 직접 변경 거부');
select lives_ok(
  $$ insert into likes (post_id, actor_user_id, pet_id)
     values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', (select a from tp)) $$,
  '① 좋아요 INSERT 경로는 통과');
select is((select like_count from posts where id = 'c1000000-0000-0000-0000-000000000001'), 1, '① 카운터 트리거는 내부 플래그로 갱신된다');
select lives_ok(
  $$ update posts set body = '수정' where id = 'c1000000-0000-0000-0000-000000000001' $$,
  '① 본문 수정은 여전히 가능');

-- ② 운영 상태·featured
select throws_ok(
  $$ update posts set featured = true where id = 'c1000000-0000-0000-0000-000000000001' $$,
  'P0001', 'featured is server-owned', '② featured 변경 거부');
reset role;
update posts set status = 'hidden_pending' where id = 'c1000000-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ update posts set status = 'published' where id = 'c1000000-0000-0000-0000-000000000001' $$,
  'P0001', 'moderated post cannot be republished', '② 숨김 글 재공개 거부');
select lives_ok(
  $$ update posts set status = 'deleted' where id = 'c1000000-0000-0000-0000-000000000001' $$,
  '② 숨김 글 삭제는 허용');
reset role;
update posts set status = 'published' where id = 'c1000000-0000-0000-0000-000000000001';
select ok(
  exists (select 1 from pg_constraint where conname = 'posts_counters_nonneg'),
  '① 비음수 체크 제약 존재');

-- ③ 양방향 차단 — A가 B를 차단
insert into blocks (blocker_id, blocked_id)
values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is(
  (select count(*)::int from posts where actor_user_id = '00000000-0000-0000-0000-000000000001'),
  0, '③ 차단당한 B 세션에서 A의 공개 글이 보이지 않는다');
select throws_ok(
  $$ insert into comments (post_id, actor_user_id, author_pet_id, body)
     values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', (select b from tp), '댓글') $$,
  '42501', null, '③ B의 댓글 INSERT는 정책 위반');
select throws_ok(
  $$ insert into likes (post_id, actor_user_id, pet_id)
     values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', (select b from tp)) $$,
  '42501', null, '③ B의 좋아요 INSERT는 정책 위반');
select is(
  (select count(*)::int from blocks),
  0, '③ B는 여전히 차단 행을 볼 수 없다 (차단당한 사실 비노출)');

-- ⑤ suspended 동물 원좌표
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
create temporary table an as
  select * from register_community_animal(
    p_name := '좌표', p_species := 'cat', p_lat := 37.50100, p_lng := 127.00100,
    p_idempotency_key := 'b3333333-0000-0000-0000-000000000001', p_handle := 'ci_qa');
grant select on an to authenticated;
create temporary table sid as
  select s.id from animal_sightings s where s.animal_id = (select id from an) limit 1;
grant select on sid to authenticated;
select lives_ok($$ select * from get_sighting_coords((select id from sid)) $$, '⑤ active 동물 본인 기록 좌표는 조회 가능');
-- suspended 전이는 운영/킬스위치만 — T1 신고(location_exposed) 경로로 정지시킨다 (0027·0042)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
insert into reports (reporter_id, target_type, target_id, reason_code)
values ('00000000-0000-0000-0000-000000000002', 'community_animal', (select id from an), 'location_exposed');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ select * from get_sighting_coords((select id from sid)) $$,
  'P0001', 'animal suspended', '⑤ suspended면 본인 기록이라도 원좌표 거부');

select * from finish();
rollback;
