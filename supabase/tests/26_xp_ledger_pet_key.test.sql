-- pgTAP: XP 원장 유니크키에 pet_id (0037) — 외부 점검 #17
--
-- 여기서 고정하는 것:
--   ① 한 보호자의 두 펫이 같은 챌린지에 참가하면 원장에 challenge_join이 **2행** (펫별).
--   ② 같은 펫의 재참가는 원장이 늘지 않는다 (멱등 유지).
--   ③ 옛 키(source_type, source_id, reason)는 사라지고 새 키에 pet_id가 있다.
--   ④ 루틴 완료 XP도 새 키에서 정상 적립·취소 정정된다 (undo_routine의 on conflict 절 회귀).
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'xp@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('첫째', 'dog', null, null, null, 'xpfirst');
select create_pet('둘째', 'cat', null, null, null, 'xpsecond');

reset role;
insert into challenges (id, slug, title, status, starts_at, ends_at, join_xp, complete_xp)
values ('ce000000-0000-0000-0000-000000000001', 'xp-walk', '산책 챌린지', 'active',
        now() - interval '1 day', now() + interval '7 days', 20, 50);

-- ③ 제약 형태
select ok(
  not exists (select 1 from pg_constraint
              where conrelid = 'public.pet_xp_ledger'::regclass and contype = 'u'
                and conname = 'pet_xp_ledger_source_type_source_id_reason_key'),
  '옛 (source_type, source_id, reason) 키가 없다');
select ok(
  exists (select 1 from pg_constraint
          where conrelid = 'public.pet_xp_ledger'::regclass
            and conname = 'pet_xp_ledger_pet_source_reason_key'),
  '새 (pet_id, source_type, source_id, reason) 키가 있다');

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ① 두 펫 참가
select join_challenge('ce000000-0000-0000-0000-000000000001', (select id from pets where handle = 'xpfirst'));
select join_challenge('ce000000-0000-0000-0000-000000000001', (select id from pets where handle = 'xpsecond'));
select is(
  (select count(*)::int from pet_xp_ledger
   where source_type = 'challenge' and reason = 'challenge_join'
     and source_id = 'ce000000-0000-0000-0000-000000000001'),
  2, '두 펫이 같은 챌린지에 참가하면 원장 2행 (펫별 적립)');
select is(
  (select amount from pet_xp_ledger
   where pet_id = (select id from pets where handle = 'xpsecond') and reason = 'challenge_join'),
  20, '둘째 펫도 join_xp 20을 받는다');

-- ② 재참가 멱등
select join_challenge('ce000000-0000-0000-0000-000000000001', (select id from pets where handle = 'xpsecond'));
select is(
  (select count(*)::int from pet_xp_ledger where reason = 'challenge_join'),
  2, '같은 펫 재참가는 원장이 늘지 않는다');

-- ④ 루틴 완료 → 취소 정정 (새 키에서 on conflict 절이 실행된다)
select complete_routine('26000000-0000-0000-0000-000000000001',
  (select id from pets where handle = 'xpfirst'),
  (select pr.id from pet_routines pr join pets p on p.id = pr.pet_id
   where p.handle = 'xpfirst' order by pr.sort_order limit 1),
  current_date, 'daily');
select is(
  (select coalesce(sum(amount), 0)::int from pet_xp_ledger
   where pet_id = (select id from pets where handle = 'xpfirst') and source_type = 'routine_log'),
  10, '루틴 완료 XP 10 적립');
select undo_routine((select id from routine_logs where idempotency_key = '26000000-0000-0000-0000-000000000001'));
select is(
  (select coalesce(sum(amount), 0)::int from pet_xp_ledger
   where pet_id = (select id from pets where handle = 'xpfirst') and source_type = 'routine_log'),
  0, '취소 정정 후 합계 0');

select * from finish();
rollback;
