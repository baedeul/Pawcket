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

commit;
