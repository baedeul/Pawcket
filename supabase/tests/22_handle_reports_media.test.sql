-- pgTAP: 잔여 공백 4종 — check_handle 가용/중복/형식, comments author_pet_id 정책,
-- reports target_type='pet' 수용, 0019 숏폼 DDL 제약 (Act-6, docs/03-analysis §① 5·8)
--
-- 기존 파일 어디에도 이 네 가지를 직접 겨눈 assertion이 없었다 — 17은 등록 흐름을
-- 보고, 19는 알림을 본다. 여기서는 함수·정책·제약 그 자체를 좁게 겨눈다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');
insert into public.profiles (user_id, handle, display_name, birthdate, timezone) values
  ('00000000-0000-0000-0000-000000000001', 'hrm_a', 'A', '1990-01-01', 'Asia/Seoul'),
  ('00000000-0000-0000-0000-000000000002', 'hrm_b', 'B', '1990-01-01', 'Asia/Seoul');

-- 0030: 위치 조회는 법정 동의를 서버에서 요구한다 (register_community_animal 경로).
insert into public.consents (user_id, consent_type, granted, doc_version)
select u.id, 'location', true, 'test' from auth.users u
on conflict (user_id, consent_type) do update set granted = true;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('체크핸들', 'dog', null, null, null, 'hrm_taken_pet');
create temporary table an as
  select * from register_community_animal(
    p_name := '체크동물', p_species := 'cat', p_lat := 37.55000, p_lng := 127.10000,
    p_idempotency_key := 'c2222222-0000-0000-0000-000000000001', p_handle := 'hrm_taken_animal');
grant select on an to authenticated;

-- ============================================================
-- ① check_handle — 가용성·형식·양방향 중복 (0013 → 0026 재정의)
-- ============================================================
select is(check_handle('hrm_available_1'), true, '① 미사용 handle은 가용');
select is(check_handle('hrm_taken_pet'), false, '② pets에 있는 handle은 불가');
select is(check_handle('hrm_taken_animal'), false, '③ community_animals에 있는 handle도 불가 (양방향)');
select is(check_handle('HRM_TAKEN_PET'), false, '④ 대소문자 무관 중복 (citext)');
select is(check_handle('ab'), false, '⑤ 3자 미만은 형식 위반');
select is(check_handle('hrm invalid!'), false, '⑥ 허용 문자(a-z0-9_.) 밖이면 형식 위반');

-- ============================================================
-- ② comments 정책 — author_pet_id는 필수 + 내 펫만 (0015)
-- ============================================================
create temporary table posttbl as
  with ins as (
    insert into posts (actor_user_id, author_pet_id, body)
    select '00000000-0000-0000-0000-000000000001', p.id, '핸들 테스트 글'
    from pets p where p.handle = 'hrm_taken_pet'
    returning id
  )
  select id from ins;
grant select on posttbl to authenticated;

select lives_ok(
  format($$insert into comments (post_id, author_pet_id, actor_user_id, body)
           values (%L, (select id from pets where handle = 'hrm_taken_pet'),
                   '00000000-0000-0000-0000-000000000001', '내 펫 명의 댓글')$$,
         (select id from posttbl)),
  '⑦ 내 펫 명의 댓글은 통과한다');

select throws_ok(
  format($$insert into comments (post_id, author_pet_id, actor_user_id, body)
           values (%L, null, '00000000-0000-0000-0000-000000000001', '주체 없는 댓글')$$,
         (select id from posttbl)),
  '42501', null, '⑧ author_pet_id가 비면 RLS가 거부한다');

set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok(
  format($$insert into comments (post_id, author_pet_id, actor_user_id, body)
           values (%L, (select id from pets where handle = 'hrm_taken_pet'),
                   '00000000-0000-0000-0000-000000000002', '남의 펫 명의 댓글')$$,
         (select id from posttbl)),
  '42501', null, '⑨ 남의 펫 명의로는 댓글을 달 수 없다');

-- ============================================================
-- ③ reports target_type='pet' — 스키마가 수용한다 (운영 판정 경로는 별개, FR-11)
-- ============================================================
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  format($$insert into reports (reporter_id, target_type, target_id, reason_code)
           values ('00000000-0000-0000-0000-000000000001', 'pet', %L, 'prohibited_other')$$,
         (select id from pets where handle = 'hrm_taken_pet')),
  '⑩ target_type=pet 신고가 체크 제약을 통과한다');
select isnt(
  (select tier from reports
   where target_type = 'pet' and reporter_id = '00000000-0000-0000-0000-000000000001'),
  null, '⑪ 트리거가 pet 신고에도 티어를 산정한다 (post/comment 전용 분기가 아니다)');

-- ============================================================
-- ④ 0019 숏폼 DDL 제약 — media_type check · duration_seconds 범위 · posts.kind
-- ============================================================
reset role;
select throws_ok(
  format($$insert into post_media (post_id, storage_path, media_type)
           values (%L, '00000000-0000-0000-0000-000000000001/x.gif', 'gif')$$,
         (select id from posttbl)),
  '23514', null, '⑫ media_type은 image/video 밖이면 거부');

select lives_ok(
  format($$insert into post_media (post_id, storage_path, media_type, duration_seconds, poster_path)
           values (%L, '00000000-0000-0000-0000-000000000001/x.mp4', 'video', 12.5,
                   '00000000-0000-0000-0000-000000000001/poster.jpg')$$,
         (select id from posttbl)),
  '⑬ video + 양수 duration_seconds + poster_path는 통과한다');

select throws_ok(
  format($$insert into post_media (post_id, storage_path, media_type, duration_seconds)
           values (%L, '00000000-0000-0000-0000-000000000001/y.mp4', 'video', 0)$$,
         (select id from posttbl)),
  '23514', null, '⑭ duration_seconds=0은 거부 (> 0 제약)');

select throws_ok(
  format($$insert into post_media (post_id, storage_path, media_type, duration_seconds)
           values (%L, '00000000-0000-0000-0000-000000000001/z.mp4', 'video', -1)$$,
         (select id from posttbl)),
  '23514', null, '⑮ 음수 duration_seconds는 거부');

select lives_ok(
  format($$insert into post_media (post_id, storage_path, media_type)
           values (%L, '00000000-0000-0000-0000-000000000001/w.jpg', 'image')$$,
         (select id from posttbl)),
  '⑯ duration_seconds 없는 이미지는 그대로 통과한다 (nullable)');

select lives_ok(
  format($$update posts set kind = 'short' where id = %L$$, (select id from posttbl)),
  '⑰ posts.kind = short는 체크 제약을 통과한다 (0019가 연 값)');

select throws_ok(
  format($$update posts set kind = 'bogus' where id = %L$$, (select id from posttbl)),
  '23514', null, '⑱ posts.kind는 photo/routine_proof/short 밖이면 거부');

select * from finish();
rollback;
