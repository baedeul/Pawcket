-- E2E 테스트 데이터 초기화 (.maestro/README.md 참조)
--
-- 흐름 1(온보딩)은 계정이 없는 상태에서만 성립하므로 매 회귀 전에 이 스크립트를 돌린다.
-- :email 파라미터로 대상 계정을 지정한다 — 다른 계정은 건드리지 않는다.
--
--   psql "$DATABASE_URL" -v email=e2e@pawcket.test -f .maestro/reset-test-data.sql
--
-- 따옴표를 붙이지 않는다. :'email' 이 인용을 붙여 주므로 호출부에서 또 감싸면
-- 값 안에 따옴표가 남아 계정을 찾지 못한다.
--
-- 주의: 반드시 로컬 또는 전용 스테이징 프로젝트에서만 실행할 것.
--       운영 프로젝트에 실행하면 해당 계정의 데이터가 복구 불가로 삭제된다.

\set ON_ERROR_STOP on

begin;

-- psql 변수는 dollar-quoted 블록 안에서 치환되지 않는다. 그래서 블록 밖에서
-- 세션 설정으로 옮겨 두고, 블록 안에서는 current_setting()으로 읽는다.
select set_config('e2e.target_email', :'email', true);

do $$
declare
  v_email text := current_setting('e2e.target_email', true);
  v_user  uuid;
begin
  if v_email is null or v_email = '' then
    raise exception 'email 파라미터가 필요합니다 (-v email=주소)';
  end if;

  select id into v_user from auth.users where email = v_email;

  if v_user is null then
    raise notice '대상 계정 없음 — 이미 초기화된 상태 (%)', v_email;
    return;
  end if;

  -- 0) v2.0: 계정의 게시물 먼저 정리 — user 삭제는 actor를 set null로 익명화만 하므로
  --    반복 실행 시 '삭제된 프로필' 글이 피드에 쌓인다 (흐름 07·08의 판정 오염 방지)
  delete from public.posts where actor_user_id = v_user;

  -- 1) 단독 보호 pet 삭제 (계정 삭제 EF와 같은 경로 — cascade가 루틴·기록까지 정리)
  perform public.delete_sole_guardian_pets(v_user);

  -- 2) 공동 보호 pet에서 남은 보호자 행 제거.
  --    0012 트리거가 owner 승계를 처리하므로 고아 pet은 생기지 않는다.
  delete from public.pet_guardians where user_id = v_user;

  -- 3) 레이트리밋 카운터 초기화 — 흐름 5(초대 1일 5회)를 같은 날 반복하려면 필요
  delete from public.rate_limit_events where user_id = v_user;

  -- 4) auth user 삭제 → profiles·consents·points·push_tokens 등이 FK cascade로 정리
  delete from auth.users where id = v_user;

  raise notice '초기화 완료: %', v_email;
end $$;

-- ── v2.0 E2E 픽스처 (Act-2) — 멱등, 공식 계정 기반이라 사용자 초기화와 무관 ─────────
-- 흐름 08: 챌린지가 draft면 참가 불가 — 로컬은 active로 강제 (0020은 draft로 시드한다)
update public.challenges set status = 'active'
where slug = 'walk-7days' and status = 'draft';

-- 흐름 09: 숏폼 UI 검증용 시드 — 이 머신은 storage-api가 없어 실제 영상 업로드가 불가하므로
-- 고정 행으로 세로 피드·액션 레일 렌더를 검증한다 (영상 재생 자체는 실기 QA 범위).
insert into public.posts (id, actor_user_id, author_pet_id, body, kind, featured)
select 'e0000000-0000-0000-0000-000000000001', null, p.id,
       'E2E 숏폼 시드 — 액션 레일 검증', 'short', false
from public.pets p where p.handle = 'pawcket_daily' and p.is_official
on conflict (id) do nothing;

insert into public.post_media (id, post_id, storage_path, media_type, duration_seconds)
values ('e0000000-0000-0000-0000-000000000002',
        'e0000000-0000-0000-0000-000000000001', 'seed/e2e-short.mp4', 'video', 12.0)
on conflict (id) do nothing;

-- 발견 탭 Founding Pets 섹션 (Act-4, C-15) — 공식 펫에게 founding_pet 배지를 시드해
-- 섹션 렌더를 검증한다. 실서비스의 배지 부여는 운영 판단(manual: true, 0016).
insert into public.pet_badges (pet_id, badge_code)
select p.id, 'founding_pet' from public.pets p
where p.is_official
on conflict do nothing;

-- ── 발견 탭 = Community Animal Network 픽스처 (pawcket-care P4-b) ─────────────────
-- 흐름 10·11이 쓰는 길동물 3마리. 좌표는 서울시청 반경 500m 안에 두어
-- `xcrun simctl location … set 37.5665,126.9780` 한 줄로 재현된다.
--
-- 기록자는 E2E 계정이 아닌 별도 시드 계정이다 — 같은 계정이 남긴 기록에는 급식 중복
-- 안내가 "누군가"가 아니라 본인으로 뜨고, contributor 합류(1→2)도 관측할 수 없다.
insert into auth.users (id, instance_id, aud, role, email, encrypted_password,
                        email_confirmed_at, created_at, updated_at)
values ('88000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'care-seed@pawcket.test', '', now(), now(), now())
on conflict (id) do nothing;

insert into public.community_animals
  (id, handle, name, species, sex, neutered, features_text, area_label,
   status, first_discoverer_id, dog_report_acknowledged_at)
values
  ('88000000-0000-0000-0000-0000000000a1', 'samsek_seed', '삼색이', 'cat',
   'female', 'yes', '삼색 무늬, 왼쪽 귀 끝 잘림(TNR)', '중구 정동',
   'active', '88000000-0000-0000-0000-000000000001', null),
  ('88000000-0000-0000-0000-0000000000a2', 'chibi_seed', '치비', 'cat',
   'unknown', 'unknown', '검정 턱시도', '중구 소공동',
   'active', '88000000-0000-0000-0000-000000000001', null),
  ('88000000-0000-0000-0000-0000000000a3', 'nurung_seed', '누렁이', 'dog',
   'male', 'unknown', '누런 진돗개 믹스', '중구 태평로',
   'active', '88000000-0000-0000-0000-000000000001', now())
on conflict (id) do update set
  name = excluded.name, species = excluded.species, status = excluded.status,
  features_text = excluded.features_text, area_label = excluded.area_label,
  -- sex·neutered도 되돌린다. 흐름 13이 "성별 female → male" 제안을 승인하므로
  -- 여기서 안 되돌리면 두 번째 실행부터 제안이 이미 반영된 값을 다시 제안한다.
  sex = excluded.sex, neutered = excluded.neutered;

-- 매 회귀마다 기록을 초깃값으로 되돌린다. 누적되면 흐름 10의 "오늘 밥 기록 없음"
-- 같은 상태 문구가 이전 실행 결과에 좌우돼 흐름이 자기 자신을 오염시킨다.
-- 흐름 12가 등록한 아이는 다음 실행에서 사전 비교 후보로 남아 단계 수를 바꾼다
-- (강아지 후보가 1마리 → 2마리가 되면 "다른 아이" 탭을 한 번 더 해야 해서 흐름이 깨진다).
--
-- 처음에는 first_discoverer_id로 골라 지웠는데 하나도 안 지워졌다: 위 블록이 이미
-- auth.users를 지웠고, 그 FK가 on delete set null이라 발견자가 null이 되어 있었다
-- (전체 스위트에서만 재현 — 흐름 12 단독 실행은 통과했다).
-- 그래서 소유자가 아니라 "시드가 아닌 것"을 기준으로 지운다. 이 스크립트는 어차피
-- 로컬·전용 스테이징 전용이고(파일 머리말), 알려진 상태로 되돌리는 것이 목적이다.
delete from public.community_animals
where id not in ('88000000-0000-0000-0000-0000000000a1',
                 '88000000-0000-0000-0000-0000000000a2',
                 '88000000-0000-0000-0000-0000000000a3');

-- 일상 게시물도 되돌린다. posts에 남아 있으면 흐름 11의 "아직 일상 기록이 없어요"가
-- 첫 실행에만 참이 되어, 두 번째 실행부터 게시 성공을 구분할 수 없다.
delete from public.posts
where subject_type = 'community_animal'
  and subject_id in ('88000000-0000-0000-0000-0000000000a1',
                     '88000000-0000-0000-0000-0000000000a2',
                     '88000000-0000-0000-0000-0000000000a3');

-- 시드 숏폼(e0…01)의 댓글도 되돌린다 — 계정 삭제는 댓글의 actor·author를 null로 만들 뿐 행을
-- 지우지 않아, 다음 실행의 흐름 09 "첫 댓글을 남겨보세요"가 거짓이 된다(2026-08-22 스위트로 확인).
delete from public.comments
where post_id = 'e0000000-0000-0000-0000-000000000001';

delete from public.animal_sightings
where animal_id in ('88000000-0000-0000-0000-0000000000a1',
                    '88000000-0000-0000-0000-0000000000a2',
                    '88000000-0000-0000-0000-0000000000a3');
delete from public.animal_contributors
where animal_id in ('88000000-0000-0000-0000-0000000000a1',
                    '88000000-0000-0000-0000-0000000000a2',
                    '88000000-0000-0000-0000-0000000000a3');

-- geom은 이미 셀 중심으로 스냅된 값을 넣는다(트리거는 RPC 경로에만 있다).
-- 삼색이의 fed는 15분 전 — 흐름 10의 급식 중복 안내(임계 90분)를 결정적으로 띄운다.
insert into public.animal_sightings
  (id, animal_id, user_id, kind, snapped_geom, idempotency_key, batch_key, created_at)
values
  ('88000000-0000-0000-0000-0000000000b1', '88000000-0000-0000-0000-0000000000a1',
   '88000000-0000-0000-0000-000000000001', 'sighted',
   extensions.ST_SetSRID(extensions.ST_MakePoint(126.9765, 37.5675), 4326),
   '88000000-0000-0000-0000-0000000000c1', '88000000-0000-0000-0000-0000000000d1',
   now() - interval '2 hours'),
  ('88000000-0000-0000-0000-0000000000b2', '88000000-0000-0000-0000-0000000000a1',
   '88000000-0000-0000-0000-000000000001', 'fed',
   extensions.ST_SetSRID(extensions.ST_MakePoint(126.9765, 37.5675), 4326),
   '88000000-0000-0000-0000-0000000000c2', '88000000-0000-0000-0000-0000000000d1',
   now() - interval '15 minutes'),
  ('88000000-0000-0000-0000-0000000000b3', '88000000-0000-0000-0000-0000000000a2',
   '88000000-0000-0000-0000-000000000001', 'sighted',
   extensions.ST_SetSRID(extensions.ST_MakePoint(126.9825, 37.5645), 4326),
   '88000000-0000-0000-0000-0000000000c3', '88000000-0000-0000-0000-0000000000d2',
   now() - interval '3 hours'),
  ('88000000-0000-0000-0000-0000000000b4', '88000000-0000-0000-0000-0000000000a3',
   '88000000-0000-0000-0000-000000000001', 'sighted',
   extensions.ST_SetSRID(extensions.ST_MakePoint(126.9735, 37.5675), 4326),
   '88000000-0000-0000-0000-0000000000c4', '88000000-0000-0000-0000-0000000000d3',
   now() - interval '5 hours');

-- 흐름 13(Wiki)이 승인할 "남의 제안" 하나. 제안자 본인은 승인할 수 없으므로
-- (proposed_by <> resolved_by, DB check) E2E 계정이 아니라 시드 계정이 제안해야 한다.
-- 삼색이의 성별은 시드에서 female이고, 제안은 "그건 사실 수컷이었다"는 정정이다.
delete from public.animal_info_edits
where animal_id in ('88000000-0000-0000-0000-0000000000a1',
                    '88000000-0000-0000-0000-0000000000a2',
                    '88000000-0000-0000-0000-0000000000a3');

insert into public.animal_info_edits
  (id, animal_id, field, old_value, new_value, status, proposed_by)
values ('88000000-0000-0000-0000-0000000000e1',
        '88000000-0000-0000-0000-0000000000a1',
        'sex', 'female', 'male', 'pending',
        '88000000-0000-0000-0000-000000000001');

-- 집계는 트리거가 올려 두지만, 위 delete는 되돌리지 않으므로 실행마다 값이 밀린다.
-- 시드 계정 1명·기록 N개로 못박아 흐름의 assert가 실행 순서에 무관해지도록 한다.
update public.community_animals a set
  sighting_count = (select count(*) from public.animal_sightings s where s.animal_id = a.id),
  contributor_count = (select count(distinct s.user_id) from public.animal_sightings s
                       where s.animal_id = a.id and s.user_id is not null),
  last_seen_at = (select max(s.created_at) from public.animal_sightings s where s.animal_id = a.id)
where a.id in ('88000000-0000-0000-0000-0000000000a1',
               '88000000-0000-0000-0000-0000000000a2',
               '88000000-0000-0000-0000-0000000000a3');

commit;
