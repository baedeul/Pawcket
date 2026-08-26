-- 0036: For You에 시청 강등(p_seen_ids) 추가 (2026-08-25 결정 — 무한 피드의 서버 축)
--
-- "본 것은 다시 보여주더라도 뒤로": 클라가 로컬 시청 기록(최근 300개)을 넘기면
-- 해당 게시물을 **제외하지 않고 후순위로** 내린다. 구현은 점수 페널티가 아니라
-- ORDER BY의 첫 정렬 키(2단 티어)다 — 0.3·ln(1+likes) 같은 항이 상한이 없어서
-- 고정 페널티(-2.0 등)로는 "미시청이 항상 앞"을 보장할 수 없다.
--
-- 시그니처가 바뀌므로 create or replace가 아니라 DROP 후 재생성이다(0023 선례):
-- 4인자 오버로드가 남으면 PostgREST rpc 호출이 두 함수 사이에서 모호해진다.
-- 기존 3~4인자 호출(구버전 앱·pgTAP 10/14)은 default '{}'로 그대로 해석된다 —
-- 이 마이그레이션을 앱 배포보다 먼저 적용해도 안전한 이유다.
drop function if exists public.for_you_feed(uuid, timestamptz, int, int);

create function public.for_you_feed(
  p_pet_id uuid default null,
  p_before timestamptz default null,
  p_limit  int default 20,
  p_offset int default 0,
  p_seen_ids uuid[] default '{}'
) returns setof public.posts
language sql stable
set search_path = public
as $$
  select p.*
  from posts p
  left join pet_public_profiles ap on ap.id = p.author_pet_id
  where p.status = 'published'
    and p.kind <> 'short'
    and p.subject_type = 'pet'        -- 0026: 길동물은 발견 탭 전용 (V2에서 개방)
    and (p_before is null or p.created_at < p_before)
  order by
    (p.id = any(coalesce(p_seen_ids, '{}'))) asc,  -- 시청 강등 — 미시청이 항상 앞 (제외 아님)
    ( exp(-extract(epoch from (now() - p.created_at)) / 129600.0)
      + 0.3 * ln(1 + p.like_count)
      + 0.6 * ln(1 + p.comment_count)
      + case when p_pet_id is not null
                  and ap.species = (select species from pets where id = p_pet_id)
             then 0.5 else 0 end
      + case when coalesce(ap.is_official, false) or p.featured then 0.8 else 0 end
      + case when p_pet_id is not null and exists (
               select 1 from follows f
               where f.follower_pet_id = p_pet_id and f.followee_pet_id = p.author_pet_id)
             then 0.4 else 0 end
    ) desc,
    p.created_at desc,
    p.id desc
  limit least(greatest(p_limit, 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

-- 하드닝 재적용 (0011 규약)
revoke execute on function public.for_you_feed(uuid, timestamptz, int, int, uuid[]) from public, anon;
grant execute on function public.for_you_feed(uuid, timestamptz, int, int, uuid[]) to authenticated, service_role;
