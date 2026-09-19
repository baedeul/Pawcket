-- pgTAP: 루틴(미션) 동시성·멱등성 (Design §8.2-①·②) + v2.0 XP 원장 (0016)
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

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('몽이', 'dog');

-- B를 가족으로 등록 (RPC 경유가 정석이나 테스트는 definer 우회)
reset role;
insert into pet_guardians (pet_id, user_id, role)
select id, '00000000-0000-0000-0000-000000000002', 'family' from pets where name = '몽이';

-- A가 완료
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select (complete_routine('10000000-0000-0000-0000-000000000001',
    (select id from pets where name = '몽이'),
    (select id from pet_routines order by sort_order limit 1),
    current_date, 'daily'))->>'is_new'),
  'true',
  'A의 첫 완료는 is_new=true'
);

-- B가 같은 슬롯 완료 시도 → 기존 기록 반환 (가족 동시성)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is(
  (select (complete_routine('10000000-0000-0000-0000-000000000002',
    (select id from pets where name = '몽이'),
    (select id from pet_routines order by sort_order limit 1),
    current_date, 'daily'))->>'is_new'),
  'false',
  'B의 중복 완료는 is_new=false (기존 기록 반환)'
);
select is(
  (select count(*)::int from routine_logs),
  1,
  '기록은 정확히 1건'
);
-- 포인트는 A에게 적립됐고 RLS가 본인 것만 보여주므로 A 세션으로 확인
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select count(*)::int from point_transactions),
  1,
  '포인트도 정확히 1회 적립 (A에게)'
);

-- A가 동일 멱등키 재전송 (오프라인 큐 재시도) → 흡수
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select (complete_routine('10000000-0000-0000-0000-000000000001',
    (select id from pets where name = '몽이'),
    (select id from pet_routines order by sort_order limit 1),
    current_date, 'daily'))->>'is_new'),
  'false',
  '동일 멱등키 재전송은 흡수'
);

-- ── v2.0: XP 원장 (0016) — 신규 완료 1건에 XP도 정확히 1회
select is(
  (select count(*)::int from pet_xp_ledger where reason = 'mission_complete'),
  1,
  'XP도 정확히 1회 적립 (pet에게)'
);
select is(
  (select (pet_level((select id from pets where name = '몽이'))).xp),
  10,
  'pet_level XP 합계 = 10'
);

-- 스트릭: 오늘 1건 완료 → 1
select is(
  (select get_streak((select id from pets where name = '몽이'))),
  1,
  '오늘 완료 → 스트릭 1'
);

-- undo → XP 반대 원장 append + 합계 0 (취소→재완료 farming 차단의 전제)
select lives_ok(
  $$ select undo_routine((select id from routine_logs limit 1)) $$,
  'undo 실행'
);
select is(
  (select (pet_level((select id from pets where name = '몽이'))).xp),
  0,
  'undo 후 XP 합계 0 (정정 원장)'
);

select * from finish();
rollback;
