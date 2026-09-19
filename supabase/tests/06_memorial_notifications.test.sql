-- pgTAP: 추모 전환 → 알림 대상 0건 (Design §8.2-③, PRD 9.1)
-- due_notifications가 memorial pet을 제외하는지 종단 검증 (0002 트리거 + 0005 함수)
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
  and id not in ('00000000-0000-0000-0000-000000000001')
on conflict do nothing;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select signup_complete(
  (current_date - interval '30 years')::date, 'owner_a', '주인A', 'Asia/Seoul',
  '[{"type":"tos","granted":true},{"type":"privacy","granted":true}]'::jsonb);
select create_pet('알림이', 'dog');

reset role;
insert into push_tokens (user_id, token, platform)
values ('00000000-0000-0000-0000-000000000001', 'test-token', 'ios');
-- fire_time을 사용자 타임존의 "지금"으로 잡아 창 안에 들게 한다
insert into notification_schedules (pet_id, user_id, category, fire_time)
select id, '00000000-0000-0000-0000-000000000001', 'routine',
       (now() at time zone 'Asia/Seoul')::time
from pets where name = '알림이';

select is(
  (select count(*)::int from due_notifications(5)),
  1,
  'active 상태에서는 발송 대상 1건'
);

-- memorial 전환 → 트리거가 스케줄 비활성 + 함수의 status 필터 이중 차단
update pets set status = 'memorial' where name = '알림이';

select is(
  (select count(*)::int from due_notifications(5)),
  0,
  'memorial 전환 즉시 발송 대상 0건 (§8.2-③)'
);
select is(
  (select count(*)::int from notification_schedules where active),
  0,
  '스케줄 자체도 비활성화됨'
);

select * from finish();
rollback;
