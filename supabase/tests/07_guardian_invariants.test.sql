-- pgTAP: 보호자 불변식 — 자기이관 차단 · 마지막 owner 보호 (분석 v0.2 🔴 #2 · #3 회귀 테스트)
-- 불변식: 살아 있는 pet은 항상 owner를 1명 이상 갖는다.
-- 실행: supabase test db (로컬 스택 필요)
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

-- A가 pet 생성 (create_pet이 A를 owner로 등록)
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$ select create_pet('몽이', 'dog') $$, 'A가 pet 생성');

reset role;
create temporary table tpet as select id from pets where name = '몽이';
grant select on tpet to authenticated;

-- ---------------------------------------------------------------------------
-- 🔴 #2 transfer_pet 자기이관
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ select transfer_pet((select id from tpet), '00000000-0000-0000-0000-000000000001') $$,
  'P0001',
  'cannot transfer to self',
  '자기 자신에게 이관 불가 (owner 0명 방지)'
);
select is(
  (select count(*)::int from pet_guardians
   where pet_id = (select id from tpet) and role = 'owner'),
  1,
  '자기이관 시도 후에도 owner 1명 유지'
);

-- ---------------------------------------------------------------------------
-- 🔴 #3-c 유일한 보호자의 자기삭제 → 거부
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ delete from pet_guardians
     where pet_id = (select id from tpet)
       and user_id = '00000000-0000-0000-0000-000000000001' $$,
  'P0001',
  'cannot remove the last guardian of a pet',
  '유일한 보호자는 자신을 삭제할 수 없음 (고아 pet 방지)'
);

-- ---------------------------------------------------------------------------
-- 🔴 #3-b 남은 보호자가 있으면 owner 승계
-- ---------------------------------------------------------------------------
reset role;
insert into pet_guardians (pet_id, user_id, role)
values ((select id from tpet), '00000000-0000-0000-0000-000000000002', 'family');

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ delete from pet_guardians
     where pet_id = (select id from tpet)
       and user_id = '00000000-0000-0000-0000-000000000001' $$,
  '남은 보호자가 있으면 owner도 탈퇴 가능'
);

reset role;
select is(
  (select count(*)::int from pet_guardians
   where pet_id = (select id from tpet) and role = 'owner'),
  1,
  '탈퇴 후 owner가 정확히 1명 (승계 완료)'
);
select is(
  (select user_id from pet_guardians
   where pet_id = (select id from tpet) and role = 'owner'),
  '00000000-0000-0000-0000-000000000002'::uuid,
  '남아 있던 family가 owner로 승계됨'
);

-- ---------------------------------------------------------------------------
-- 🔴 #3-a pets 삭제 cascade는 가드에 막히지 않아야 함
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ delete from pets where id = (select id from tpet) $$,
  'pet 삭제 시 보호자 cascade가 가드에 막히지 않음'
);
select is(
  (select count(*)::int from pet_guardians where pet_id = (select id from tpet)),
  0,
  'cascade로 보호자 행 전부 정리됨'
);

select * from finish();
rollback;
