-- pgTAP: For You 오프셋 페이지네이션 정합 (0023) — E-7
--
-- 역사: 0018의 created_at 커서 근사는 부스트 받은 오래된 게시물이 1페이지에 오면
-- 그보다 새로운 게시물을 전부 잃는다(이 테스트의 초기 버전이 실행으로 재현 — have 0/want 7).
-- 0023이 오프셋 + 안정 정렬(score, created_at, id)로 교체했다. 계약:
--   ① 페이지 경계 중복 없음  ② 누락 없음(전 페이지 합집합 = 전체)  ③ 순서 일치
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'a@test.local');
-- 0043: 사용자 데이터 INSERT는 프로필(가입 완료)을 요구한다 — 테스트 사용자에게 프로필을 준다
insert into public.profiles (user_id, handle, display_name, birthdate)
select id, 'u_' || substr(replace(id::text, '-', ''), 25, 8), 'U', '1990-01-01' from auth.users
where id::text like '00000000-0000-0000-0000-%'
on conflict do nothing;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select create_pet('초코', 'dog', null, null, null, 'choco');

reset role;
create temporary table tp as
  select id from pets where handle = 'choco';
grant select on tp to authenticated;

-- 7건, 1분 간격 (0021 시드가 상주하므로 판정은 b0000000-% id로 스코프)
insert into posts (id, actor_user_id, author_pet_id, body, created_at)
select ('b0000000-0000-0000-0000-00000000000' || i)::uuid,
       '00000000-0000-0000-0000-000000000001', tp.id,
       '커서 글 ' || i, now() - (i || ' minutes')::interval
from tp, generate_series(1, 7) as i;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 전체 기대 집합 (한 번에 50건 요청)
create temporary table want as
  select id, created_at from for_you_feed((select id from tp), null, 50)
  where id::text like 'b0000000-%';

select is((select count(*)::int from want), 7, '기준 집합 7건');

-- 3건씩 오프셋으로 걷는다 — 실제 화면(useInfiniteQuery)과 같은 방식.
-- 0021 시드가 페이지에 섞이므로 판정 대상만 got에 모은다.
create temporary table got (id uuid, created_at timestamptz, page_no int);
do $$
declare
  off int := 0;
  batch int;
begin
  loop
    create temporary table page as
      select id, created_at from for_you_feed((select id from tp), null, 3, off);
    select count(*) into batch from page;
    if batch = 0 then drop table page; exit; end if;
    insert into got select id, created_at, off from page where id::text like 'b0000000-%';
    off := off + 3;
    drop table page;
  end loop;
end $$;

select is(
  (select count(*)::int from got),
  (select count(distinct id)::int from got),
  '① 페이지 경계 중복 없음'
);
select is(
  (select count(distinct id)::int from got), 7,
  '② 누락 없음 — 전 페이지 합집합 = 전체'
);
select is(
  (select array_agg(id order by page_no, created_at desc) from got),
  (select array_agg(id order by created_at desc) from want),
  '③ 페이지를 이어 붙인 순서가 단일 조회와 일치 (안정 정렬)'
);

-- ④ 동률 created_at 2건이 페이지 경계(limit 1)에 걸려도 id 안정 정렬로 중복·누락 없음
reset role;
insert into posts (id, actor_user_id, author_pet_id, body, created_at)
select ('b0000000-0000-0000-0000-0000000000a' || i)::uuid,
       '00000000-0000-0000-0000-000000000001', tp.id,
       '동률 글 ' || i, now() - interval '99 minutes'
from tp, generate_series(1, 2) as i;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select count(distinct id)::int from (
     select id from for_you_feed((select id from tp), null, 50, 0)
     union all
     select id from for_you_feed((select id from tp), null, 50, 50)
   ) pages
   where id::text like 'b0000000-%'),
  9,
  '④ 동률 경계 포함 전량 유일 수집 (7 + 동률 2)'
);

-- ⑤ 0022 회귀 가드: kind='short'는 홈 For You에서 제외된다
--    (Act-2가 실행으로 잡은 결함의 자동 검증 — 전면 재스캔이 가드 부재를 지적)
reset role;
insert into posts (id, actor_user_id, author_pet_id, body, kind)
select 'b0000000-0000-0000-0000-0000000000ff', '00000000-0000-0000-0000-000000000001', tp.id,
       '숏폼은 홈에 안 나온다', 'short'
from tp;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select count(*)::int from for_you_feed((select id from tp), null, 50, 0)
   where id = 'b0000000-0000-0000-0000-0000000000ff'),
  0,
  '⑤ kind=short 홈 피드 제외 (0022 회귀 가드)'
);

select * from finish();
rollback;
