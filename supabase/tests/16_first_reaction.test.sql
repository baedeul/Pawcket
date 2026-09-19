-- pgTAP: first_reaction_received 서버측 발행 (0025) — 🔴#13
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('초코', 'dog', null, null, null, 'choco');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select create_pet('나비', 'cat', null, null, null, 'nabi');

reset role;
create temporary table tp as
  select handle::text as h, id from pets where handle in ('choco', 'nabi');

-- 더미 키 설정 (로컬 no-op 게이트 해제) + 초코 게시물 1건
insert into analytics_config (posthog_key, posthog_host)
values ('phc_test_dummy', 'http://localhost:9');
insert into posts (id, actor_user_id, author_pet_id, body)
select 'd0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', id, '첫 글'
from tp where h = 'choco';

create temporary table q0 as select count(*) as n from net.http_request_queue;

-- ① 자기(guardian) 좋아요 — 발행 없음
insert into likes (post_id, pet_id, actor_user_id)
select 'd0000000-0000-0000-0000-000000000001', id, '00000000-0000-0000-0000-000000000001'
from tp where h = 'choco';
select is(
  (select count(*)::int from net.http_request_queue) - (select n::int from q0),
  0, '① 자기 반응은 발행하지 않는다'
);

-- ② 타인(B, 나비 명의) 첫 좋아요 — 발행 1건
insert into likes (post_id, pet_id, actor_user_id)
select 'd0000000-0000-0000-0000-000000000001', id, '00000000-0000-0000-0000-000000000002'
from tp where h = 'nabi';
select is(
  (select count(*)::int from net.http_request_queue) - (select n::int from q0),
  1, '② 타인 첫 좋아요가 first_reaction_received를 큐잉한다'
);
select is(
  (select (convert_from(body, 'utf8')::jsonb)->>'event' from net.http_request_queue
   order by id desc limit 1),
  'first_reaction_received', '③ 이벤트명'
);
select is(
  (select (convert_from(body, 'utf8')::jsonb)->>'distinct_id' from net.http_request_queue
   order by id desc limit 1),
  '00000000-0000-0000-0000-000000000001', '④ 수신 주체 = 게시물 펫의 owner guardian'
);

-- ⑤ 두 번째 반응(댓글) — 더 발행하지 않는다
insert into comments (post_id, author_pet_id, actor_user_id, body)
select 'd0000000-0000-0000-0000-000000000001', id, '00000000-0000-0000-0000-000000000002', '귀여워요'
from tp where h = 'nabi';
select is(
  (select count(*)::int from net.http_request_queue) - (select n::int from q0),
  1, '⑤ 이후 반응은 발행하지 않는다 (첫 1회)'
);

-- ⑥ 키 미설정이면 no-op (로컬·CI 안전) — 새 펫·새 글·타인 반응이어도 큐잉 0
delete from analytics_config;
insert into posts (id, actor_user_id, author_pet_id, body)
select 'd0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', id, '나비 글'
from tp where h = 'nabi';
insert into likes (post_id, pet_id, actor_user_id)
select 'd0000000-0000-0000-0000-000000000002', id, '00000000-0000-0000-0000-000000000001'
from tp where h = 'choco';
select is(
  (select count(*)::int from net.http_request_queue) - (select n::int from q0),
  1, '⑥ 키 미설정이면 no-op'
);

select * from finish();
rollback;
