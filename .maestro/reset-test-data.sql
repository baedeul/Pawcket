-- E2E 테스트 데이터 초기화 (.maestro/README.md 참조)
--
-- 흐름 1(온보딩)은 계정이 없는 상태에서만 성립하므로 매 회귀 전에 이 스크립트를 돌린다.
-- :email 파라미터로 대상 계정을 지정한다 — 다른 계정은 건드리지 않는다.
--
--   psql "$DATABASE_URL" -v email="'e2e@lobit.test'" -f .maestro/reset-test-data.sql
--
-- 주의: 반드시 로컬 또는 전용 스테이징 프로젝트에서만 실행할 것.
--       운영 프로젝트에 실행하면 해당 계정의 데이터가 복구 불가로 삭제된다.

\set ON_ERROR_STOP on

begin;

do $$
declare
  v_user uuid;
begin
  select id into v_user from auth.users where email = :email;

  if v_user is null then
    raise notice '대상 계정 없음 — 이미 초기화된 상태';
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

  raise notice '초기화 완료: %', :email;
end $$;

commit;
