-- pgTAP: pet_guardians RLS — 타인 pet 탈취 차단 (분석 결함 #1 회귀 테스트)
-- 실행: supabase test db (로컬 스택 필요)
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

-- 사용자 2명 생성
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

-- A가 create_pet으로 반려동물 생성
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ select create_pet('몽이', 'dog') $$,
  'A는 create_pet으로 생성 가능'
);
select is(
  (select count(*)::int from pet_routines pr join pets p on p.id = pr.pet_id where p.name = '몽이'),
  5,
  '강아지 기본 루틴 5종 시드'
);

-- B가 A의 pet에 자신을 owner로 삽입 시도 → RLS가 차단해야 함
-- 주의: B에게는 pets가 비노출이라 서브쿼리가 0행이 되므로, pet id를 temp table로 고정한다
reset role;
create temporary table tpet as select id from pets limit 1;
grant select on tpet to authenticated;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok(
  $$ insert into pet_guardians (pet_id, user_id, role)
     select id, '00000000-0000-0000-0000-000000000002', 'owner' from tpet $$,
  '42501',
  null,
  'B는 타인 pet에 guardian 삽입 불가 (치명 결함 #1 차단)'
);
-- B는 A의 pet을 볼 수도 없어야 함
select is(
  (select count(*)::int from pets),
  0,
  'B에게 타인 pet 비노출'
);

select * from finish();
rollback;
