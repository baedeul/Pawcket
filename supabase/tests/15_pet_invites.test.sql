-- pgTAP: 친구 초대 게임화 (0024) — FR-28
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

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('초코', 'dog', null, null, null, 'choco');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select create_pet('나비', 'cat', null, null, null, 'nabi');

reset role;
create temporary table tp as
  select handle::text as h, id from pets where handle in ('choco', 'nabi');
grant select on tp to authenticated;

-- ① 생성: 초코 guardian(A)이 코드 발급, 재호출 시 같은 코드 (멱등)
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
create temporary table tc as
  select create_pet_invite((select id from tp where h='choco')) as code;
select is(
  (select create_pet_invite((select id from tp where h='choco'))),
  (select code from tc),
  '① 펫당 코드 1개 재사용 (멱등)'
);

-- ② 남의 펫으로는 발급 불가
select throws_ok(
  $$ select create_pet_invite((select id from tp where h='nabi')) $$,
  'not a guardian',
  '② guardian이 아니면 발급 거부'
);

-- ③ 클레임: 나비 guardian(B)이 코드로 클레임 → 상호 팔로우
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select lives_ok(
  $$ select claim_pet_invite((select code from tc), (select id from tp where h='nabi')) $$,
  '③ 클레임 성립'
);
select is(
  (select count(*)::int from follows
   where (follower_pet_id = (select id from tp where h='nabi')
          and followee_pet_id = (select id from tp where h='choco'))
      or (follower_pet_id = (select id from tp where h='choco')
          and followee_pet_id = (select id from tp where h='nabi'))),
  2,
  '④ 상호 팔로우 2행'
);
select is(
  (select actor_user_id from follows
   where follower_pet_id = (select id from tp where h='choco')),
  '00000000-0000-0000-0000-000000000001'::uuid,
  '⑤ 초대한 쪽 팔로우 행의 actor는 초대 생성자 (감사 축)'
);
-- pets는 guardian RLS로 B에게 안 보인다 — 공개 뷰로 판정
select is(
  (select follower_count from pet_public_profiles where id = (select id from tp where h='choco')),
  1,
  '⑥ 카운터 트리거 반영'
);

-- ⑦ 재클레임 멱등 — 팔로우가 늘지 않는다
select lives_ok(
  $$ select claim_pet_invite((select code from tc), (select id from tp where h='nabi')) $$,
  '⑦ 재클레임 허용 (멱등)'
);
-- E2E 잔류 데이터가 있을 수 있어 이 테스트의 두 펫으로 스코프한다 (시드 오염 대비 관행)
select is(
  (select count(*)::int from follows
   where follower_pet_id in (select id from tp) and followee_pet_id in (select id from tp)),
  2,
  '⑦b 팔로우 행 불변'
);

-- ⑧ 자기 초대 클레임 거부 (같은 보호자 펫 파밍 차단)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ select claim_pet_invite((select code from tc), (select id from tp where h='choco')) $$,
  'cannot claim own invite',
  '⑧ 자기 초대 클레임 거부'
);

select * from finish();
rollback;
