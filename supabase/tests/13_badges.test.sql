-- pgTAP: claim_badges 판정 4분기 (0016·0017) — first_post·friends·streak·challenge (Design v2.0 §8.2)
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
  and id not in ('00000000-0000-0000-0000-000000000001')
on conflict do nothing;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select signup_complete((current_date - interval '20 years')::date, 'badge_a', '배지', 'Asia/Seoul',
  '[{"type":"tos","granted":true},{"type":"privacy","granted":true}]'::jsonb);
select create_pet('배지견', 'dog', null, null, null, 'badge_pet');
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select create_pet('친구냥', 'cat', null, null, null, 'friend_pet');

reset role;
create temporary table ta as select id from pets where handle = 'badge_pet';
create temporary table tb as select id from pets where handle = 'friend_pet';
grant select on ta, tb to authenticated;

-- ① 아무 조건도 없으면 부여 0
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select count(*)::int from claim_badges((select id from ta))),
  0,
  '① 조건 미충족 → 부여 0'
);

-- ② first_post: 게시물 1건 후 부여
select lives_ok(
  $$ insert into posts (actor_user_id, author_pet_id, body)
     select '00000000-0000-0000-0000-000000000001', (select id from ta), '첫 글' $$,
  '게시물 작성'
);
select is(
  (select string_agg(c, ',') from claim_badges((select id from ta)) as t(c)),
  'first_post',
  '② first_post 부여'
);

-- ③ friends_1: 맞팔 성립 후 부여 (편팔로우만으로는 미부여를 먼저 확인)
select lives_ok(
  $$ insert into follows (follower_pet_id, followee_pet_id, actor_user_id)
     select (select id from ta), (select id from tb), '00000000-0000-0000-0000-000000000001' $$,
  'A→B 팔로우'
);
select is(
  (select count(*)::int from claim_badges((select id from ta))),
  0,
  '③-1 편팔로우는 친구가 아니다 → 미부여'
);
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
insert into follows (follower_pet_id, followee_pet_id, actor_user_id)
select (select id from tb), (select id from ta), '00000000-0000-0000-0000-000000000002';
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select string_agg(c, ',') from claim_badges((select id from ta)) as t(c)),
  'friends_1',
  '③-2 맞팔 → friends_1 부여'
);

-- ④ streak_7: 7일 연속 기록 후 부여 (superuser로 로그 시드)
reset role;
insert into routine_logs (idempotency_key, pet_id, routine_id, slot_date, completed_by)
select gen_random_uuid(), (select id from ta),
       (select id from pet_routines where pet_id = (select id from ta) order by sort_order limit 1),
       (now() at time zone 'Asia/Seoul')::date - s,
       '00000000-0000-0000-0000-000000000001'
from generate_series(0, 6) s;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select string_agg(c, ',') from claim_badges((select id from ta)) as t(c)),
  'streak_7',
  '④ 7일 연속 → streak_7 부여'
);

-- ⑤ challenge_finisher: completed_at 세팅 후 부여 (완주 판정은 운영 — Design §11.3)
reset role;
insert into challenges (slug, title, starts_at, ends_at, status)
values ('badge-ch', '배지 챌린지', now() - interval '1 day', now() + interval '7 days', 'active');
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select join_challenge((select id from challenges where slug = 'badge-ch'), (select id from ta));
reset role;
update challenge_participants set completed_at = now()
where pet_id = (select id from ta);
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select string_agg(c, ',') from claim_badges((select id from ta)) as t(c)),
  'challenge_finisher',
  '⑤ 완주 판정 → challenge_finisher 부여'
);

select * from finish();
rollback;
