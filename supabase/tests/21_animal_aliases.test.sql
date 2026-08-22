-- pgTAP: 길동물 개인 별명 + 공동 피드 내용 잠금 (0031) — pawcket-care V1.1 P1
--
-- 여기서 고정하는 두 가지:
--   ① 별명은 **나만 본다** — 같은 서클(caretaker)이라도 남의 별명은 0행이다.
--     공용 이름(Wiki 승인제)과 별개의 개인 축이라는 것이 이 기능의 정체성이다.
--   ② 공동 피드의 게시물 내용은 작성자 본인도 못 바꾼다 — 여러 발견자의 기록이
--     섞이는 공간에서 내용 바꿔치기는 없다. 단 soft delete(status)는 남는다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local'),
  ('00000000-0000-0000-0000-000000000003', 'c@test.local');
insert into public.profiles (user_id, handle, display_name, birthdate) values
  ('00000000-0000-0000-0000-000000000001', 'al_a', 'A', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000002', 'al_b', 'B', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000003', 'al_c', 'C', '1990-01-01');
-- 0030: 위치를 쓰는 RPC(register 경유 find_nearby)는 법정 동의를 서버에서 요구한다
insert into public.consents (user_id, consent_type, granted, doc_version)
select u.id, 'location', true, 'test' from auth.users u
on conflict (user_id, consent_type) do update set granted = true;

-- A가 등록(=First Discoverer=contributor). 시드 길동물이 없는 외곽 좌표 — 근처에
-- 후보가 있으면 register가 사전 비교를 요구해(DUPLICATE_REVIEW_REQUIRED) 테스트가 묶인다.
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
create temporary table an as
  select * from register_community_animal(
    p_name := '별명이', p_species := 'cat', p_lat := 35.30123, p_lng := 129.30456,
    p_idempotency_key := 'd1111111-0000-0000-0000-000000000001', p_handle := 'alias_qa');
grant select on an to authenticated;

-- ============================================================
-- ① 별명 — 쓰기는 caretaker만, 읽기는 나만
-- ============================================================
-- 0032: 등록 때 적은 이름은 등록자의 별명으로 들어간다 (공용 이름은 handle)
select is(
  (select alias from animal_aliases
    where animal_id = (select id from an)),
  '별명이', '① 등록 때 적은 이름은 등록자의 개인 별명으로 들어간다');

select lives_ok(
  format($$update animal_aliases set alias = '치즈'
            where user_id = '00000000-0000-0000-0000-000000000001' and animal_id = %L$$,
         (select id from an)),
  '② 기록한 적 있는 사람(등록자)은 별명을 바꾼다');

-- B를 caretaker로 (목격 1건 → contributor 자동 등재)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select confirm_sighting(
  p_animal_id := (select id from an), p_kinds := array['sighted'],
  p_lat := 35.30125, p_lng := 129.30458,
  p_idempotency_key := 'd2222222-0000-0000-0000-000000000001');

select is(
  (select count(*)::int from animal_aliases where animal_id = (select id from an)),
  0, '③ 같은 서클(caretaker)이라도 남의 별명은 0행 — 별명은 나만 본다');

select lives_ok(
  format($$insert into animal_aliases (user_id, animal_id, alias)
           values ('00000000-0000-0000-0000-000000000002', %L, '까망이')$$,
         (select id from an)),
  '④ 다른 발견자는 같은 아이에게 자기만의 별명을 붙인다');

-- C는 기록한 적 없다
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}';
select throws_ok(
  format($$insert into animal_aliases (user_id, animal_id, alias)
           values ('00000000-0000-0000-0000-000000000003', %L, '남의개')$$,
         (select id from an)),
  '42501', null, '⑤ 기록한 적 없는 사람은 별명을 못 붙인다');

set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  format($$insert into animal_aliases (user_id, animal_id, alias)
           values ('00000000-0000-0000-0000-000000000001', %L, %L)$$,
         (select id from an), repeat('가', 31)),
  '23514', null, '⑥ 별명은 30자까지다');

select lives_ok(
  format($$update animal_aliases set alias = '체다'
            where user_id = '00000000-0000-0000-0000-000000000001' and animal_id = %L$$,
         (select id from an)),
  '⑦ 내 별명은 승인 없이 즉시 바꾼다 — Wiki 공용 이름과 다른 축이다');

-- 공용 이름은 카드 뷰로 읽는다 — 베이스 테이블은 authenticated에서 revoke돼 있다(0026)
select is(
  (select name from community_animal_cards where id = (select id from an)),
  'alias_qa', '⑧ 별명을 바꿔도 공용 이름(= handle)은 그대로다');

-- ============================================================
-- ② 공동 피드 내용 잠금 — 작성자 본인도 수정 불가, soft delete는 유지
-- ============================================================
create temporary table ap as
  select (create_animal_post(
    p_animal_id := (select id from an), p_body := '오늘도 잘 지내요',
    p_idempotency_key := 'd3333333-0000-0000-0000-000000000001')).id as id;
grant select on ap to authenticated;

select throws_ok(
  format($$update posts set body = '바꿔치기' where id = %L$$, (select id from ap)),
  'P0001', 'community animal posts are immutable',
  '⑨ 길동물 게시물 내용은 작성자 본인도 못 바꾼다');

select lives_ok(
  format($$update posts set status = 'deleted' where id = %L$$, (select id from ap)),
  '⑩ 실수 게시의 구제(soft delete)는 남는다 — 삭제는 조작이 아니다');

-- 펫 게시물 무회귀 — 잠금은 community_animal 주체에만 건다
create temporary table pt as
  select (create_pet('별명견', 'dog', null, null, null, 'alias_pet')).id as id;
grant select on pt to authenticated;
insert into posts (actor_user_id, author_pet_id, body)
values ('00000000-0000-0000-0000-000000000001', (select id from pt), '내 펫 글');

select lives_ok(
  format($$update posts set body = '수정한 펫 글'
            where author_pet_id = %L and body = '내 펫 글'$$, (select id from pt)),
  '⑪ 내 펫 게시물은 여전히 수정된다 (무회귀)');

-- ============================================================
-- ③ anon은 별명 테이블에 아무 권한이 없다
-- ============================================================
reset role;
select is(
  (select count(*)::int from unnest(array['SELECT','INSERT','UPDATE','DELETE']) p
    where has_table_privilege('anon', 'public.animal_aliases', p)),
  0, '⑫ anon은 별명 테이블에 권한 0');

select * from finish();
rollback;
