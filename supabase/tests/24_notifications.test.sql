-- pgTAP: 활동 알림함 (0035) — 트리거 fan-out·자기반응 억제·RLS·차단·dedupe
--
-- 여기서 고정하는 것:
--   ① 알림은 대상 펫의 **보호자 전원**에게 간다(가족 모델, 무료 티어 N≤2).
--   ② 자기 반응(같은 펫 guardian)은 알림이 아니다 — 0025와 같은 술어.
--   ③ 읽기는 수신자 본인 + 차단 양방향 필터. 쓰기는 트리거·RPC뿐(직접 쓰기 42501).
--   ④ 언좋아요→재좋아요는 재알림 없음(dedupe unique + on conflict do nothing).
--   ⑤ 길동물 게시물(author_pet_id null)은 v1에서 알림 없음.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'nt-a@test.local'),  -- A: 펫 P 소유자
  ('00000000-0000-0000-0000-000000000002', 'nt-b@test.local'),  -- B: 초대로 P의 가족
  ('00000000-0000-0000-0000-000000000003', 'nt-c@test.local'),  -- C: 타인 (펫 Q)
  ('00000000-0000-0000-0000-000000000004', 'nt-d@test.local');  -- D: 차단될 타인 (펫 R)
insert into public.profiles (user_id, handle, display_name, birthdate) values
  ('00000000-0000-0000-0000-000000000001', 'nt_a', 'A', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000002', 'nt_b', 'B', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000003', 'nt_c', 'C', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000004', 'nt_d', 'D', '1990-01-01');

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
create temporary table pp as select (create_pet('알림P','dog', null, null, null, 'nt_pet_p')).id as id;
grant select on pp to authenticated;
-- A의 게시물 X (고정 id — INSERT RETURNING은 CTAS 서브쿼리에 못 들어간다)
insert into posts (id, actor_user_id, author_pet_id, subject_type, subject_id, body, kind, status)
select 'aa000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
       pp.id, 'pet', pp.id, '알림 테스트 글', 'photo', 'published' from pp;
create temporary table px as select 'aa000000-0000-0000-0000-000000000001'::uuid as id;
grant select on px to authenticated;

-- B가 초대 수락으로 가족 합류 (⑤ invite_accepted도 여기서 검증)
create temporary table inv as
  select (invite_guardian((select id from pp), 'family')).code as code;
grant select on inv to authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select lives_ok(
  $$ select accept_invite((select code from inv)) $$,
  '⓪ 초대 수락이 성공한다');

-- C·D의 펫
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
create temporary table pq as select (create_pet('알림Q','cat', null, null, null, 'nt_pet_q')).id as id;
grant select on pq to authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000004","role":"authenticated"}';
create temporary table pr as select (create_pet('알림R','cat', null, null, null, 'nt_pet_r')).id as id;
grant select on pr to authenticated;

-- ① C가 X에 좋아요 → A·B 둘 다 수신 (보호자 전원 fan-out)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
insert into likes (post_id, pet_id, actor_user_id)
select px.id, pq.id, '00000000-0000-0000-0000-000000000003' from px, pq;
reset role;
select is(
  (select count(*)::int from notifications
    where category = 'like' and post_id = (select id from px)),
  2, '① 좋아요는 보호자 전원(A·B)에게 알림');
select is(
  (select count(*)::int from notifications
    where category = 'like'
      and recipient_user_id in ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002')
      and actor_pet_id = (select id from pq)),
  2, '② 수신자 축이 정확하다 (actor_pet = Q)');

-- ③ 자기 반응 억제 — 가족 B가 자기 펫 게시물에 좋아요
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
insert into likes (post_id, pet_id, actor_user_id)
select px.id, pp.id, '00000000-0000-0000-0000-000000000002' from px, pp;
reset role;
select is(
  (select count(*)::int from notifications where category = 'like'),
  2, '③ 같은 펫 guardian의 좋아요는 알림 0건 (자기반응 억제)');

-- ④ 댓글 → preview·comment_id
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
insert into comments (post_id, actor_user_id, author_pet_id, body)
select px.id, '00000000-0000-0000-0000-000000000003', pq.id, '정말 귀여워요! 산책 코스가 어디인가요?' from px, pq;
reset role;
select is(
  (select body_preview from notifications
    where category = 'comment' and recipient_user_id = '00000000-0000-0000-0000-000000000001'),
  '정말 귀여워요! 산책 코스가 어디인가요?', '④ 댓글 알림은 미리보기를 담는다');
select is(
  (select count(*)::int from notifications where category = 'comment' and comment_id is not null),
  2, '⑤ 댓글 알림은 comment_id를 담고 보호자 전원에게 간다');

-- ⑥ 팔로우 → followee 보호자 전원, target_pet 기록
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
insert into follows (follower_pet_id, followee_pet_id, actor_user_id)
select pq.id, pp.id, '00000000-0000-0000-0000-000000000003' from pq, pp;
reset role;
select is(
  (select count(*)::int from notifications
    where category = 'follow' and target_pet_id = (select id from pp)
      and actor_pet_id = (select id from pq)),
  2, '⑥ 팔로우 알림 — target_pet = P, 보호자 전원');

-- ⑦ invite_accepted — 수신자는 초대자 A뿐
select is(
  (select count(*)::int from notifications where category = 'invite_accepted'),
  1, '⑦ 초대 수락 알림은 1건');
select is(
  (select recipient_user_id from notifications where category = 'invite_accepted'),
  '00000000-0000-0000-0000-000000000001'::uuid, '⑧ 수신자 = 초대자 A');

-- ⑨ RLS: C는 자기 수신분만 (여기선 0건)
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
select is(
  (select count(*)::int from notifications),
  0, '⑨ 타인은 남의 알림을 못 본다 (수신자 본인만)');

-- ⑩ 직접 쓰기 금지 — INSERT/UPDATE/DELETE 전부 권한 없음
select throws_ok(
  $$ insert into notifications (recipient_user_id, category)
     values ('00000000-0000-0000-0000-000000000003', 'like') $$,
  '42501', null, '⑩ authenticated 직접 INSERT는 42501');
select is(
  (select count(*)::int from unnest(array['INSERT','UPDATE','DELETE']) as p
    where has_table_privilege('authenticated', 'public.notifications', p)),
  0, '⑪ authenticated에는 SELECT 외 테이블 권한이 없다 (0009 자동 부여 revoke 확인)');

-- ⑫ mark_notifications_read — 본인 것만 읽음 처리
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select mark_notifications_read(now());
reset role;
select is(
  (select count(*)::int from notifications
    where recipient_user_id = '00000000-0000-0000-0000-000000000001' and read_at is null),
  0, '⑫ A의 알림은 전부 읽음');
select cmp_ok(
  (select count(*)::int from notifications
    where recipient_user_id = '00000000-0000-0000-0000-000000000002' and read_at is null),
  '>=', 1, '⑬ B의 알림은 그대로 미읽음');

-- ⑭ 차단 소급 숨김 + dedupe: D가 X에 좋아요 → A가 D 차단 → A의 목록에서 사라짐.
--    이어서 C가 언좋아요→재좋아요 해도 알림 수 불변(dedupe).
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000004","role":"authenticated"}';
insert into likes (post_id, pet_id, actor_user_id)
select px.id, pr.id, '00000000-0000-0000-0000-000000000004' from px, pr;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
insert into blocks (blocker_id, blocked_id)
values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004');
select is(
  (select count(*)::int from notifications
    where category = 'like' and actor_pet_id = (select id from pr)),
  0, '⑭ 차단한 상대의 알림은 소급해서 숨는다 (read-time RLS 필터)');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
delete from likes where post_id = (select id from px) and pet_id = (select id from pq);
insert into likes (post_id, pet_id, actor_user_id)
select px.id, pq.id, '00000000-0000-0000-0000-000000000003' from px, pq;
reset role;
select is(
  (select count(*)::int from notifications
    where category = 'like' and actor_pet_id = (select id from pq)),
  2, '⑮ 언좋아요→재좋아요는 재알림 없음 (dedupe 유지, A·B 각 1건 그대로)');

select * from finish();
rollback;
