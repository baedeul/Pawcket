-- pgTAP: 펫 프로필 승격 (0013) — handle·공개 뷰·is_official 보호 (Design v2.0 §8.2)
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

-- ① A가 handle 지정 생성
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ select create_pet('몽이', 'dog', null, null, null, 'mongi') $$,
  'handle 지정 create_pet 성공'
);
select is(
  (select handle::text from pets where name = '몽이'),
  'mongi',
  'handle 저장'
);

-- ② handle 미지정 시 자동 생성 (구앱 호환 경로)
select lives_ok($$ select create_pet('나비', 'cat') $$, 'handle 미지정 생성 성공');
select ok(
  (select handle::text like 'pet\_%' escape '\' from pets where name = '나비'),
  'handle 자동 생성 (pet_ 접두)'
);

-- ③ 형식 위반 거부
select throws_like(
  $$ select create_pet('불량', 'dog', null, null, null, 'BAD HANDLE!') $$,
  '%invalid handle format%',
  'handle 형식 위반 거부 (HANDLE_TAKEN 계열)'
);

-- ④ B가 같은 handle로 생성 → HANDLE_TAKEN
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_like(
  $$ select create_pet('짝퉁', 'dog', null, null, null, 'mongi') $$,
  '%handle taken%',
  'handle 중복 거부 (HANDLE_TAKEN)'
);

-- ⑤ 공개 뷰: B가 A의 펫을 조회할 수 있다 (pets 원 테이블은 guardian 한정 유지)
select is(
  (select count(*)::int from pet_public_profiles where handle = 'mongi'),
  1,
  '타인 펫을 공개 뷰로 조회 가능'
);
select is(
  (select count(*)::int from pets where handle = 'mongi'),
  0,
  'pets 원 테이블은 여전히 guardian 한정'
);

-- ⑥ 공개 뷰에 돌봄 필드 부재 (weight_kg·neutered 비공개 — Design v2.0 §3.2)
reset role;
select is(
  (select count(*)::int from information_schema.columns
   where table_schema = 'public' and table_name = 'pet_public_profiles'
     and column_name in ('weight_kg','neutered')),
  0,
  '공개 뷰에 돌봄 필드(weight_kg·neutered) 없음'
);

-- ⑦ is_official은 guardian이어도 클라이언트 UPDATE 불가 (운영 전용)
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_like(
  $$ update pets set is_official = true where handle = 'mongi' $$,
  '%operator-managed%',
  'is_official 클라이언트 변경 차단'
);

select * from finish();
rollback;
