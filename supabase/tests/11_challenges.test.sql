-- pgTAP: 챌린지 (0017) — 참가 멱등·기간 검증·태그 게시 제약 (Design v2.0 §8.2)
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('초코', 'dog', null, null, null, 'choco_ch');

reset role;
insert into challenges (slug, title, starts_at, ends_at, status, join_xp)
values ('test-walk', '테스트 산책', now() - interval '1 day', now() + interval '7 days', 'active', 10);
insert into challenges (slug, title, starts_at, ends_at, status)
values ('test-ended', '끝난 챌린지', now() - interval '10 days', now() - interval '1 day', 'ended');
create temporary table tch as select id from challenges where slug = 'test-walk';
create temporary table tended as select id from challenges where slug = 'test-ended';
create temporary table tp as select id from pets where handle = 'choco_ch';
grant select on tch, tended, tp to authenticated;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ① 참가 성공 + 참가 XP
select lives_ok(
  $$ select join_challenge((select id from tch), (select id from tp)) $$,
  '활성 챌린지 참가 성공'
);
select is(
  (select count(*)::int from pet_xp_ledger where reason = 'challenge_join'),
  1,
  '참가 XP 1회 적립'
);

-- ② 재참가 멱등 — 행도 XP도 늘지 않는다
select lives_ok(
  $$ select join_challenge((select id from tch), (select id from tp)) $$,
  '재참가는 멱등 흡수'
);
-- E2E 잔류 참가 행이 있을 수 있어 이 테스트의 펫으로 스코프한다 (시드 오염 대비 관행)
select is(
  (select count(*)::int from challenge_participants
   where pet_id = (select id from tp)),
  1,
  '참가 행 1건 유지'
);
select is(
  (select count(*)::int from pet_xp_ledger where reason = 'challenge_join'),
  1,
  '재참가 시 XP 재지급 없음 (원장 유니크)'
);

-- ③ 종료 챌린지 참가 거부
select throws_like(
  $$ select join_challenge((select id from tended), (select id from tp)) $$,
  '%challenge closed%',
  '기간 외 참가 거부 (CHALLENGE_CLOSED)'
);

-- ④ 챌린지 태그 게시: 참가 펫은 허용
select lives_ok(
  $$ insert into posts (actor_user_id, author_pet_id, challenge_id, body)
     select '00000000-0000-0000-0000-000000000001', (select id from tp),
            (select id from tch), '산책 인증!' $$,
  '참가 챌린지 태그 게시 성공'
);

-- ⑤ 미참가 챌린지 태그 게시 거부 (0017 posts_insert_own 재정의)
select throws_ok(
  $$ insert into posts (actor_user_id, author_pet_id, challenge_id, body)
     select '00000000-0000-0000-0000-000000000001', (select id from tp),
            (select id from tended), '미참가 인증 위조' $$,
  '42501', null,
  '미참가 챌린지 태그 게시 차단'
);

select * from finish();
rollback;
