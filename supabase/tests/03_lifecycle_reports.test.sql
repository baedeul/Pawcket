-- pgTAP: 수명주기 상태 머신 + T1 신고 트리거 + 티어 동기화 (Design §8.2-③⑥, §3.3)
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
on conflict do nothing;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('나비', 'cat');

-- memorial 전환 → 루틴·알림 자동 비활성 (§3.3)
update pets set status = 'memorial' where name = '나비';
select is(
  (select count(*)::int from pet_routines pr join pets p on p.id = pr.pet_id
   where p.name = '나비' and pr.active),
  0,
  'memorial 전환 시 루틴 전체 비활성'
);

-- 잘못된 전이 차단: memorial → transferred
select throws_like(
  $$ update pets set status = 'transferred' where name = '나비' $$,
  '%invalid pet status transition%',
  'memorial → transferred 전이 거부'
);

-- 7일 내 복원 허용 + 루틴 복원
update pets set status = 'active' where name = '나비';
select is(
  (select count(*)::int from pet_routines pr join pets p on p.id = pr.pet_id
   where p.name = '나비' and pr.active),
  5,
  '복원 시 루틴 재활성 (고양이 기본 5종)'
);

-- T1 신고: 즉시 숨김 + 1시간 SLA (§17.1)
reset role;
insert into posts (id, actor_user_id, body)
values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '테스트');
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
insert into reports (reporter_id, target_type, target_id, reason_code)
values ('00000000-0000-0000-0000-000000000001', 'post',
        '20000000-0000-0000-0000-000000000001', 'abuse_ongoing');
reset role;
select is(
  (select status from posts where id = '20000000-0000-0000-0000-000000000001'),
  'hidden_pending',
  'T1 신고 즉시 게시물 숨김'
);
select is((select tier::text from reports limit 1), 'T1', '티어 자동 산정');
select ok(
  (select sla_due_at <= now() + interval '61 minutes' from reports limit 1),
  'T1 SLA = 1시간'
);

-- 티어 매핑 동기화: SQL ↔ 클라이언트 상수 (report-tiers.ts와 동일해야 함)
select is((select report_tier_for('location_exposed')::text), 'T1', 'location_exposed=T1');
select is((select report_tier_for('spam')::text), 'T3', 'spam=T3');

select * from finish();
rollback;
