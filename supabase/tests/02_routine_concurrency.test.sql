-- pgTAP: 루틴 동시성·멱등성 (Design §8.2-①·② — 본 설계의 핵심 제약)
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('몽이', 'dog');

-- B를 가족으로 등록 (RPC 경유가 정석이나 테스트는 definer 우회)
reset role;
insert into pet_guardians (pet_id, user_id, role)
select id, '00000000-0000-0000-0000-000000000002', 'family' from pets;

-- A가 완료
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select (complete_routine('10000000-0000-0000-0000-000000000001',
    (select id from pets limit 1),
    (select id from pet_routines order by sort_order limit 1),
    current_date, 'daily'))->>'is_new'),
  'true',
  'A의 첫 완료는 is_new=true'
);

-- B가 같은 슬롯 완료 시도 → 기존 기록 반환 (가족 동시성)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is(
  (select (complete_routine('10000000-0000-0000-0000-000000000002',
    (select id from pets limit 1),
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
    (select id from pets limit 1),
    (select id from pet_routines order by sort_order limit 1),
    current_date, 'daily'))->>'is_new'),
  'false',
  '동일 멱등키 재전송은 흡수'
);

select * from finish();
rollback;
