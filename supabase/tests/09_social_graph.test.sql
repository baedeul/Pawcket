-- pgTAP: pet↔pet 소셜 그래프 (0014·0015) — 팔로우·게시 주체·좋아요 계정당 1회 (Design v2.0 §8.2)
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

-- A: 초코 / B: 나비·나비2 (다두)
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('초코', 'dog', null, null, null, 'choco');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select create_pet('나비', 'cat', null, null, null, 'nabi');
select create_pet('나비2', 'cat', null, null, null, 'nabi2');

-- 펫 id 고정 (RLS 밖에서 — 01 테스트 패턴)
reset role;
create temporary table tp as
  select handle::text as h, id from pets where handle in ('choco','nabi','nabi2');
grant select on tp to authenticated;

-- ============ follows ============
-- ① A(초코)가 나비 팔로우
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ insert into follows (follower_pet_id, followee_pet_id, actor_user_id)
     select (select id from tp where h='choco'), (select id from tp where h='nabi'),
            '00000000-0000-0000-0000-000000000001' $$,
  '내 펫 명의 팔로우 성공'
);

-- ② 카운터 캐시
reset role;
select is((select follower_count  from pets where handle='nabi'),  1, 'followee follower_count +1');
select is((select following_count from pets where handle='choco'), 1, 'follower following_count +1');

-- ③ B가 A의 펫(초코) 명의로 팔로우 시도 → 거부 (guardian 검증)
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok(
  $$ insert into follows (follower_pet_id, followee_pet_id, actor_user_id)
     select (select id from tp where h='choco'), (select id from tp where h='nabi2'),
            '00000000-0000-0000-0000-000000000002' $$,
  '42501', null,
  '타인 펫 명의 팔로우 차단'
);

-- ④ 자기 팔로우 차단 (check 제약)
select throws_ok(
  $$ insert into follows (follower_pet_id, followee_pet_id, actor_user_id)
     select (select id from tp where h='nabi'), (select id from tp where h='nabi'),
            '00000000-0000-0000-0000-000000000002' $$,
  '23514', null,
  '자기 팔로우 차단'
);

-- ============ posts 주체 ============
-- ⑤ A가 초코 명의 게시 성공
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ insert into posts (id, actor_user_id, author_pet_id, body)
     select '90000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
            (select id from tp where h='choco'), '초코의 첫 글' $$,
  '내 펫 명의 게시 성공'
);

-- ⑥ A가 B의 펫(나비) 명의 게시 → 거부
select throws_ok(
  $$ insert into posts (actor_user_id, author_pet_id, body)
     select '00000000-0000-0000-0000-000000000001', (select id from tp where h='nabi'), '위조' $$,
  '42501', null,
  '타인 펫 명의 게시 차단'
);

-- ⑦ 펫 주체 없는 게시 → 거부 (author_pet_id not null 강제)
select throws_ok(
  $$ insert into posts (actor_user_id, body)
     values ('00000000-0000-0000-0000-000000000001', '주체 없음') $$,
  '42501', null,
  'author_pet_id 없는 게시 차단'
);

-- ⑧ memorial 펫 신규 게시 차단
select lives_ok($$ update pets set status='memorial' where id=(select id from tp where h='choco') $$,
  '초코 추모 전환');
select throws_ok(
  $$ insert into posts (actor_user_id, author_pet_id, body)
     select '00000000-0000-0000-0000-000000000001', (select id from tp where h='choco'), '추모 후 글' $$,
  '42501', null,
  'memorial 펫 신규 게시 차단'
);
select lives_ok($$ update pets set status='active' where id=(select id from tp where h='choco') $$,
  '초코 복원 (7일 내)');

-- ============ likes: 계정당 1회 ============
-- ⑨ B가 나비 명의로 좋아요 성공
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select lives_ok(
  $$ insert into likes (post_id, pet_id, actor_user_id)
     select '90000000-0000-0000-0000-000000000001', (select id from tp where h='nabi'),
            '00000000-0000-0000-0000-000000000002' $$,
  '펫 명의 좋아요 성공'
);

-- ⑩ 같은 계정이 다른 펫(나비2)으로 재시도 → 계정당 1회 유니크 위반
select throws_ok(
  $$ insert into likes (post_id, pet_id, actor_user_id)
     select '90000000-0000-0000-0000-000000000001', (select id from tp where h='nabi2'),
            '00000000-0000-0000-0000-000000000002' $$,
  '23505', null,
  '펫을 바꿔도 계정당 1회 (다두 어뷰징 차단)'
);

-- ⑪ 언팔로우 → 카운터 감소 (Act-1: 감소 경로 검증 추가)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ delete from follows
     where follower_pet_id = (select id from tp where h='choco')
       and followee_pet_id = (select id from tp where h='nabi') $$,
  '언팔로우 (A의 초코 명의 — guardian 삭제 정책)'
);
reset role;
select is(
  (select follower_count from pets where handle = 'nabi'),
  0,
  '언팔로우 시 follower_count 감소'
);

select * from finish();
rollback;
