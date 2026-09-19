-- pgTAP: For You 휴리스틱 (0018) — 부스트 순서·차단 필터·개인화 (Design v2.0 §8.2)
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local'),
  ('00000000-0000-0000-0000-000000000003', 'c@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

-- A: 강아지 초코 / B: 고양이 나비 / C: 강아지 콩이
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('초코', 'dog', null, null, null, 'choco');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select create_pet('나비', 'cat', null, null, null, 'nabi');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
select create_pet('콩이', 'dog', null, null, null, 'kong');

reset role;
create temporary table tp as
  select handle::text as h, id from pets where handle in ('choco','nabi','kong');
grant select on tp to authenticated;

-- 게시물 3건 (같은 시각으로 고정 — 최신성 동률, 부스트만 순서를 가른다)
insert into posts (id, actor_user_id, author_pet_id, body, created_at) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
   (select id from tp where h='nabi'), '나비 글 (고양이)', now() - interval '1 hour'),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003',
   (select id from tp where h='kong'), '콩이 글 (강아지·featured)', now() - interval '1 hour'),
  ('a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002',
   (select id from tp where h='nabi'), '나비 글 2 (고양이)', now() - interval '1 hour');
update posts set featured = true where id = 'a0000000-0000-0000-0000-000000000002';

-- ① A(강아지 초코) 시점: featured + 같은 종(강아지) 부스트를 받은 콩이 글이 1위
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
-- 0021 시드 게시물이 상주하므로 판정은 이 테스트가 만든 3건으로 스코프한다 (limit 50)
select is(
  (select id from for_you_feed((select id from tp where h='choco'), null, 50)
   where id::text like 'a0000000-%' limit 1),
  'a0000000-0000-0000-0000-000000000002',
  'featured + 종 매칭 부스트가 1위'
);

-- ② 펫 없이도 동작 (개인화 없이 featured 부스트만)
select is(
  (select id from for_you_feed(null, null, 50)
   where id::text like 'a0000000-%' limit 1),
  'a0000000-0000-0000-0000-000000000002',
  'p_pet_id 없이도 동작 (featured 1위)'
);

-- ③ 전체 3건 노출
select is(
  (select count(*)::int from for_you_feed((select id from tp where h='choco'), null, 50)
   where id::text like 'a0000000-%'),
  3,
  '차단 없는 상태에서 전체 노출'
);

-- ④ A가 B(나비 보호자)를 차단 → 나비 글 2건이 사라진다 (RLS 차단 필터 상속 — invoker)
select lives_ok(
  $$ insert into blocks (blocker_id, blocked_id)
     values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002') $$,
  '차단 등록'
);
select is(
  (select count(*)::int from for_you_feed((select id from tp where h='choco'), null, 50)
   where id::text like 'a0000000-%'),
  1,
  '차단한 보호자의 게시물 제외 (posts_select RLS 상속)'
);

-- ⑤ limit 상한 (50 초과 요구는 50으로 캡 — 함수가 죽지 않는지)
select lives_ok(
  $$ select count(*) from for_you_feed((select id from tp where h='choco'), null, 500) $$,
  'limit 상한 캡 동작'
);

select * from finish();
rollback;
