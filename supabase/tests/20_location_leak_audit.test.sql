-- pgTAP: 위치 유출 시나리오 감사 — pawcket-care P5 (Design §6 "위치 유출 시나리오 QA")
-- PRD v2.1 §12.1
--
-- 다른 테스트들은 "이 경로로는 못 본다"를 하나씩 확인한다. 이 파일은 반대로 간다:
-- **읽을 수 있는 면 전체를 훑어서 허용목록과 대조한다.** 앞으로 누군가 뷰에 원좌표
-- 컬럼을 하나 붙이거나 좌표 반환 RPC를 열면, 그 사람이 테스트를 새로 쓰지 않아도
-- 여기서 터진다. 길동물의 위치는 한 번 새면 되돌릴 수 없다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local'),
  ('00000000-0000-0000-0000-000000000002', 'b@test.local');
insert into public.profiles (user_id, handle, display_name, birthdate) values
  ('00000000-0000-0000-0000-000000000001', 'lk_a', 'A', '1990-01-01'),
  ('00000000-0000-0000-0000-000000000002', 'lk_b', 'B', '1990-01-01');

-- ============================================================
-- ① 읽을 수 있는 좌표 컬럼 전수 — 허용목록 대조
-- ============================================================
select is(
  (select coalesce(string_agg(c.relname || '.' || a.attname, ', ' order by c.relname, a.attname), '(없음)')
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
     join pg_type t on t.oid = a.atttypid
    where n.nspname = 'public' and a.attnum > 0 and not a.attisdropped
      and t.typname in ('geometry', 'geography')
      and has_column_privilege('authenticated', c.oid, a.attnum, 'SELECT')),
  'animal_sightings.snapped_geom',
  '① authenticated가 읽을 수 있는 좌표 컬럼은 스냅된 것 하나뿐이다');

select is(
  (select coalesce(string_agg(c.relname || '.' || a.attname, ', '), '(없음)')
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
     join pg_type t on t.oid = a.atttypid
    where n.nspname = 'public' and a.attnum > 0 and not a.attisdropped
      and t.typname in ('geometry', 'geography')
      and has_column_privilege('anon', c.oid, a.attnum, 'SELECT')),
  '(없음)', '② anon은 좌표를 한 컬럼도 읽지 못한다');

-- ============================================================
-- ② 좌표를 돌려주는 함수 전수 — 통로는 get_sighting_coords 하나여야 한다
-- ============================================================
-- snap_to_cell은 인자로 받은 좌표를 뭉개서 돌려주는 순수 함수라 통로가 아니다.
-- 그 외에 geometry를 반환하는 실행 가능 함수가 생기면 여기서 잡힌다.
select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '(없음)')
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     join pg_type t on t.oid = p.prorettype
    where n.nspname = 'public' and t.typname in ('geometry', 'geography')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  'snap_to_cell', '③ 좌표를 반환하는 함수는 순수 스냅 함수뿐이다');

-- ============================================================
-- ③ 원좌표 테이블은 어떤 뷰도 참조하지 않는다
-- ============================================================
-- security definer 뷰가 하나라도 이 테이블을 끌어오면 RLS를 우회해 새어 나간다.
select is(
  (select count(*)::int
     from pg_views v
    where v.schemaname = 'public'
      and v.definition ilike '%animal_sighting_coords%'),
  0, '④ 어떤 public 뷰도 원좌표 테이블을 참조하지 않는다');

-- 소유자·service_role은 남는다(운영·마이그레이션 경로). 막아야 하는 것은 앱이 쓰는
-- 두 역할이다 — 여기에 select 한 톨이라도 붙으면 PostgREST로 그대로 뚫린다.
select is(
  (select coalesce(string_agg(g, ', ' order by g), '(권한 없음)') from (
     select r || ':' || p as g
       from unnest(array['anon', 'authenticated']) r,
            unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p
      where has_table_privilege(r, 'public.animal_sighting_coords', p)) x),
  '(권한 없음)', '⑤ anon·authenticated는 원좌표 테이블에 아무 권한이 없다');

-- ============================================================
-- ④ 실제 데이터로 확인 — 저장된 값이 원좌표가 아니라 셀 중심이다
-- ============================================================
-- 0030: 위치 조회는 법정 동의를 서버에서 요구한다. 테스트 사용자도 동의를 남긴다
-- (앱은 세그먼트 진입 시 사전 설명 → consents.location 순으로 받는다).
insert into public.consents (user_id, consent_type, granted, doc_version)
select u.id, 'location', true, 'test' from auth.users u
on conflict (user_id, consent_type) do update set granted = true;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

create temporary table an as
  select * from register_community_animal(
    p_name := '유출검사', p_species := 'cat',
    -- 격자 경계에 걸치지 않는 어중간한 좌표를, 시드 길동물이 없는 곳(부산)에 둔다.
    -- 근처에 후보가 있으면 register가 사전 비교를 요구해(DUPLICATE_REVIEW_REQUIRED)
    -- 감사 테스트가 시드 데이터에 묶인다.
    p_lat := 35.159321, p_lng := 129.075612,
    p_idempotency_key := 'c1111111-0000-0000-0000-000000000001', p_handle := 'leak_qa');
grant select on an to authenticated;

select is(
  (select count(*)::int from animal_sightings s
    where s.animal_id = (select id from an)
      and extensions.ST_Equals(s.snapped_geom,
            extensions.ST_SetSRID(extensions.ST_MakePoint(129.075612, 35.159321), 4326))),
  0, '⑥ 저장된 좌표는 입력한 원좌표와 같지 않다 (서버가 스냅했다)');

select is(
  (select count(*)::int from animal_sightings s
    where s.animal_id = (select id from an)
      and not extensions.ST_Equals(s.snapped_geom, public.snap_to_cell(s.snapped_geom))),
  0, '⑦ 읽히는 좌표는 전부 셀 중심값이다 (다시 스냅해도 그대로)');

-- ============================================================
-- ⑤ 재랜덤화 금지 — 흐림값이 조회마다 바뀌면 교차 추정으로 역산된다
-- ============================================================
select ok(
  (select count(distinct extensions.ST_AsText(s.snapped_geom)) = 1
     from animal_sightings s where s.animal_id = (select id from an)),
  '⑧ 같은 지점의 기록은 같은 셀에 떨어진다');

select is(
  (select extensions.ST_AsText(public.snap_to_cell(
            extensions.ST_SetSRID(extensions.ST_MakePoint(129.075612, 35.159321), 4326)))),
  (select extensions.ST_AsText(public.snap_to_cell(
            extensions.ST_SetSRID(extensions.ST_MakePoint(129.075612, 35.159321), 4326)))),
  '⑨ 같은 좌표를 다시 스냅해도 같은 셀이다 (재랜덤화 없음)');

-- 카드 뷰가 내주는 좌표도 셀 중심이어야 한다 — 지도가 그리는 값이 바로 이것이다.
select is(
  (select count(*)::int from community_animal_cards c
    where c.id = (select id from an)
      and not extensions.ST_Equals(
            public.snap_to_cell(extensions.ST_SetSRID(
              extensions.ST_MakePoint(c.cell_lng, c.cell_lat), 4326)),
            extensions.ST_SetSRID(extensions.ST_MakePoint(c.cell_lng, c.cell_lat), 4326))),
  0, '⑩ 카드 뷰의 cell_lat/lng도 셀 중심값이다');

-- ============================================================
-- ⑥ 남의 기록의 원좌표는 RPC로도 못 본다
-- ============================================================
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok(
  format($$select * from get_sighting_coords(%L)$$,
         (select s.id from animal_sightings s where s.animal_id = (select id from an) limit 1)),
  null, null, '⑪ 남의 기록에는 유일한 통로도 닫혀 있다');

-- ============================================================
-- ⑦ 동의 없는 위치 조회는 서버가 막는다 (0030 — 위치정보법 근거를 서버가 가진다)
-- ============================================================
-- 삭제는 소유자 역할로 한다. authenticated로 남의 동의 행을 지우려 하면 RLS가
-- 0행을 지우고 조용히 성공해, 게이트가 열려 있는 것처럼 보인다(실행으로 확인).
reset role;
delete from public.consents
 where user_id = '00000000-0000-0000-0000-000000000002' and consent_type = 'location';
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok(
  $$select * from find_nearby_animal_candidates(35.159321, 129.075612, 'cat')$$,
  'P0001', 'location consent required',
  '⑫ 위치 동의가 없으면 주변 조회 자체가 거부된다');

select * from finish();
rollback;
