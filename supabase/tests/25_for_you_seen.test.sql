-- pgTAP: For You 시청 강등 (0036) — 무한 피드의 서버 축
--
-- 여기서 고정하는 것:
--   ① 강등은 **2단 티어**다 — featured+부스트로 점수가 아무리 높아도 seen이면 모든 미시청 뒤.
--   ② 고정 seen 배열로 오프셋을 걸어도 중복·누락 없음 (0023 계약이 5인자에서도 유지).
--   ③ 전부 seen이어도 전부 반환된다 — 제외가 아니라 후순위 (무한 리사이클의 전제).
--   ④ p_seen_ids '{}'는 4인자 호출과 결과가 같다 (구버전 앱·pgTAP 10/14 하위 호환).
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'fs@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('시청이', 'dog', null, null, null, 'seenpet');

reset role;
create temporary table tp as select id from pets where handle = 'seenpet';
grant select on tp to authenticated;

-- 5건 — c1은 featured + 좋아요 500(ln 부스트가 어떤 고정 페널티보다 크다), 최신
insert into posts (id, actor_user_id, author_pet_id, body, featured, like_count, created_at)
select ('cd000000-0000-0000-0000-00000000000' || i)::uuid,
       '00000000-0000-0000-0000-000000000001', tp.id,
       '시청 글 ' || i,
       (i = 1), case when i = 1 then 500 else 0 end,
       now() - (i || ' minutes')::interval
from tp, generate_series(1, 5) as i;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ① 티어 강등: c1(부스트 최상위)을 seen으로 → 스코프 5건 중 마지막
create temporary table t1 as
  select id, row_number() over () as rn
  from for_you_feed((select id from tp), null, 50, 0,
                    array['cd000000-0000-0000-0000-000000000001']::uuid[])
  where id::text like 'cd000000-%';
select is(
  (select id from t1 order by rn desc limit 1),
  'cd000000-0000-0000-0000-000000000001'::uuid,
  '① seen이면 featured+부스트여도 모든 미시청 뒤로 (티어 > 점수)');
select is((select count(*)::int from t1), 5, '② 강등이지 제외가 아니다 — 5건 전부 반환');

-- ②' 고정 seen 배열(c1·c3)로 2건씩 오프셋 워크 — 중복·누락 없음, 순서 일치
create temporary table want2 as
  select id, row_number() over () as rn
  from for_you_feed((select id from tp), null, 50, 0,
                    array['cd000000-0000-0000-0000-000000000001',
                          'cd000000-0000-0000-0000-000000000003']::uuid[])
  where id::text like 'cd000000-%';
create temporary table got2 (id uuid, page_no int, rn_in_page int);
do $$
declare
  v_off int := 0;
  v_page int := 0;
  v_cnt int;
begin
  loop
    insert into got2 (id, page_no, rn_in_page)
    select id, v_page, row_number() over ()
    from for_you_feed((select id from tp), null, 2, v_off,
                      array['cd000000-0000-0000-0000-000000000001',
                            'cd000000-0000-0000-0000-000000000003']::uuid[]);
    get diagnostics v_cnt = row_count;
    exit when v_cnt < 2 or v_page > 20;
    v_off := v_off + 2;
    v_page := v_page + 1;
  end loop;
end $$;
select is(
  (select count(*)::int from (select id from got2 where id::text like 'cd000000-%' group by id having count(*) > 1) d),
  0, '③ 페이지 경계 중복 없음 (seen 배열 고정)');
select is(
  (select count(distinct id)::int from got2 where id::text like 'cd000000-%'),
  5, '④ 누락 없음 — 전 페이지 합집합 = 전체');
select is(
  (select array_agg(id order by page_no, rn_in_page)
     from (select distinct on (id) id, page_no, rn_in_page from got2
           where id::text like 'cd000000-%' order by id, page_no, rn_in_page) u),
  (select array_agg(id order by rn) from want2),
  '⑤ 오프셋 워크 순서 = 한 번에 읽은 순서');

-- ③' 전부 seen → 전부 반환, seen끼리는 점수순(= 빈 배열일 때와 같은 상대 순서)
create temporary table allseen as
  select id, row_number() over () as rn
  from for_you_feed((select id from tp), null, 50, 0,
                    (select array_agg(id) from t1))
  where id::text like 'cd000000-%';
select is((select count(*)::int from allseen), 5, '⑥ 전부 seen이어도 5건 전부 반환');
select is(
  (select array_agg(id order by rn) from allseen),
  (select array_agg(id order by rn) from (
     select id, row_number() over () as rn
     from for_you_feed((select id from tp), null, 50, 0, '{}'::uuid[])
     where id::text like 'cd000000-%') b),
  '⑦ 전부 seen ⇒ 상대 순서는 점수순 그대로');

-- ④' 하위 호환: '{}' = 4인자 호출
select is(
  (select array_agg(id order by rn) from (
     select id, row_number() over () as rn
     from for_you_feed((select id from tp), null, 50, 0, '{}'::uuid[])
     where id::text like 'cd000000-%') a),
  (select array_agg(id order by rn) from (
     select id, row_number() over () as rn
     from for_you_feed((select id from tp), null, 50, 0)
     where id::text like 'cd000000-%') b),
  '⑧ p_seen_ids 기본값 = 기존 4인자 호출과 동일');

select * from finish();
rollback;
