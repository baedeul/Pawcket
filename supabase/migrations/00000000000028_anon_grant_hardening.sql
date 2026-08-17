-- Pawcket migration 0028: anon 최소 권한 하드닝 — pawcket-care P4 점검에서 발견
--
-- 0009의 `alter default privileges ... grant all`이 신규 테이블마다 anon에게
-- TRUNCATE/REFERENCES/TRIGGER까지 준다. 실측(preview): 37개 중 33개 테이블이 해당.
--
-- 노출 위험은 없다 — anon은 어떤 테이블에도 SELECT/INSERT/UPDATE/DELETE가 없고
-- PostgREST는 TRUNCATE를 호출할 수 없다. 다만 최소 권한 원칙 위반이고, 나중에
-- anon 경로로 SQL을 실행하는 지점이 하나라도 생기면 파괴적 권한이 그대로 열려 있다.
-- 0011의 하드닝 관행("기본 부여를 되돌린다")을 기존·신규 테이블 모두에 적용한다.

revoke truncate, references, trigger on all tables in schema public from anon;

-- 앞으로 만들어질 테이블에도 같은 규칙을 건다 (이 마이그레이션 이후 create되는 것들)
alter default privileges in schema public revoke truncate, references, trigger on tables from anon;

-- 참고: authenticated의 DML은 유지한다. 그쪽은 RLS가 행 단위로 막는 설계이고
-- (0026 animal_sighting_coords처럼) 노출되면 안 되는 테이블은 명시적으로 revoke했다.
