-- pgTAP: 계정 삭제 데이터 처리 (Design §6.3·§8.2-⑦, FR-13)
-- EF(account-delete)가 호출하는 SQL 경로 검증: 단독 pets 삭제 + 공동 기록 익명화(FK set null)
-- Act-1 확장: v2.0 소셜 자산 — 펫 삭제 시 follows·likes cascade, posts 익명화(author_pet set null)
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

-- A: 공동 pet(B와 공유) / B: 단독 pet
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('공동이', 'dog');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select create_pet('단독이', 'cat');

reset role;
-- B를 공동이의 family로 등록
insert into pet_guardians (pet_id, user_id, role)
select id, '00000000-0000-0000-0000-000000000002', 'family' from pets where name = '공동이';

-- B의 활동: 공동이 루틴 완료 + 게시물 작성
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select complete_routine('40000000-0000-0000-0000-000000000001',
  (select id from pets where name = '공동이'),
  (select pr.id from pet_routines pr join pets p on p.id = pr.pet_id
   where p.name = '공동이' order by pr.sort_order limit 1),
  current_date, 'daily');
reset role;
insert into posts (id, actor_user_id, body)
values ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'B의 글');

-- Act-1: v2.0 소셜 자산 시드 — 단독이(B의 펫)의 게시물 + 팔로우 + 좋아요
insert into posts (id, actor_user_id, author_pet_id, body)
select '40000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002',
       id, '단독이의 글' from pets where name = '단독이';
insert into follows (follower_pet_id, followee_pet_id, actor_user_id)
select s.id, g.id, '00000000-0000-0000-0000-000000000002'
from (select id from pets where name = '단독이') s,
     (select id from pets where name = '공동이') g;
insert into likes (post_id, pet_id, actor_user_id)
select '40000000-0000-0000-0000-000000000002', id, '00000000-0000-0000-0000-000000000002'
from pets where name = '단독이';

-- === B 계정 삭제 시퀀스 (EF와 동일 순서) ===
-- 1) 단독 guardian pets 삭제
select lives_ok(
  $$ select delete_sole_guardian_pets('00000000-0000-0000-0000-000000000002') $$,
  'delete_sole_guardian_pets 실행'
);
select is((select count(*)::int from pets where name = '단독이'), 0, 'B 단독 pet 삭제됨');
select is((select count(*)::int from pets where name = '공동이'), 1, '공동 pet은 유지');

-- 2) auth user 삭제 → FK cascade/set null (0003 조정 검증)
delete from auth.users where id = '00000000-0000-0000-0000-000000000002';

select is(
  (select count(*)::int from routine_logs where completed_by is null),
  1,
  '공동 pet 루틴 기록은 completed_by=NULL로 익명 보존'
);
select is(
  (select actor_user_id from posts where id = '40000000-0000-0000-0000-000000000002'),
  null,
  '게시물 actor_user_id NULL 익명화 (keep_posts 경로)'
);
select is(
  (select count(*)::int from pet_guardians
   where user_id = '00000000-0000-0000-0000-000000000002'),
  0,
  'guardian 행은 cascade 삭제'
);

-- Act-1: v2.0 소셜 자산 — 펫(단독이) 삭제의 결과 (Design v2.0 §6.3)
select is(
  (select author_pet_id from posts where id = '40000000-0000-0000-0000-000000000003'),
  null,
  '펫 삭제 시 게시물 author_pet_id NULL 익명화 (글은 보존)'
);
select is(
  (select count(*)::int from follows
   where actor_user_id = '00000000-0000-0000-0000-000000000002'),
  0,
  '펫 삭제 시 팔로우 cascade 삭제'
);
select is(
  (select count(*)::int from likes
   where actor_user_id = '00000000-0000-0000-0000-000000000002'),
  0,
  '펫 삭제 시 좋아요 cascade 삭제'
);

select * from finish();
rollback;
