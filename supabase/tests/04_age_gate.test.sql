-- pgTAP: 연령 게이트 서버 강제 (Design §8.2-④, FR-02) + 신고 rate limit 회귀 (0010)
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');

-- ① 만 13세: 클라이언트를 우회한 직접 RPC 호출도 서버가 거부해야 한다
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_like(
  $$ select signup_complete(
       (current_date - interval '13 years')::date, 'kid_handle', '키드', 'Asia/Seoul',
       '[{"type":"tos","granted":true},{"type":"privacy","granted":true}]'::jsonb) $$,
  '%age restricted%',
  '만 14세 미만 signup_complete 직접 호출 거부 (AGE_RESTRICTED)'
);

-- ② 필수 동의 누락도 거부
select throws_like(
  $$ select signup_complete(
       (current_date - interval '20 years')::date, 'adult_handle', '성인', 'Asia/Seoul',
       '[{"type":"tos","granted":true}]'::jsonb) $$,
  '%required consent missing%',
  '필수 동의(privacy) 누락 거부 (CONSENT_REQUIRED)'
);

-- ③ 정상 가입은 통과
select lives_ok(
  $$ select signup_complete(
       (current_date - interval '20 years')::date, 'adult_handle', '성인', 'Asia/Seoul',
       '[{"type":"tos","granted":true},{"type":"privacy","granted":true}]'::jsonb) $$,
  '만 14세 이상 + 필수 동의는 가입 성공'
);

-- ④⑤ 신고 rate limit: 10건/시간 — 11건째 거부 (0010 트리거)
reset role;
insert into posts (id, actor_user_id, body)
values ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '대상');
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ insert into reports (reporter_id, target_type, target_id, reason_code)
     select '00000000-0000-0000-0000-000000000001', 'post',
            '30000000-0000-0000-0000-000000000001', 'spam'
     from generate_series(1, 10) $$,
  '신고 10건까지 허용'
);
select throws_like(
  $$ insert into reports (reporter_id, target_type, target_id, reason_code)
     values ('00000000-0000-0000-0000-000000000001', 'post',
             '30000000-0000-0000-0000-000000000001', 'spam') $$,
  '%rate limit exceeded%',
  '11건째 신고 거부 (RATE_LIMITED)'
);

select * from finish();
rollback;
