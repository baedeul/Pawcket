-- Pawcket migration 0023: For You 오프셋 페이지네이션 — Act-4 (E-7이 잡은 결함 수정)
--
-- 결함: 점수순 페이지의 마지막 created_at을 커서로 쓰면(0018 근사), 부스트 받은 오래된
-- 게시물(공식 시드)이 1페이지에 오는 순간 2페이지의 `created_at <` 필터가 그보다 새로운
-- 게시물을 전부 걸러낸다 — 중복/누락 수준이 아니라 실손실 (pgTAP 14가 실행으로 재현).
--
-- 수정: 점수 정렬을 유지한 채 오프셋으로 걷는다. limit 캡이 50이라 오프셋 비용은 무시 가능.
-- 페이지 사이에 새 글이 끼면 한 건이 중복될 수 있다 — 클라이언트가 id로 dedupe (FeedScreen).
-- p_before는 호환용으로 남긴다(전달 시 시점 고정 필터로 동작).
--
-- 시그니처가 바뀌므로 구 함수를 명시적으로 drop (create or replace는 오버로드를 만든다).

drop function if exists public.for_you_feed(uuid, timestamptz, int);

create function public.for_you_feed(
  p_pet_id uuid default null,
  p_before timestamptz default null,
  p_limit  int default 20,
  p_offset int default 0
) returns setof public.posts
language sql stable
set search_path = public
as $$
  select p.*
  from posts p
  left join pet_public_profiles ap on ap.id = p.author_pet_id
  where p.status = 'published'
    and p.kind <> 'short'          -- 0022: 숏폼은 숏폼 탭 전용
    and (p_before is null or p.created_at < p_before)
  order by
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
    p.id desc                       -- 동률 안정 정렬 — 오프셋 페이징의 전제
  limit least(greatest(p_limit, 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

-- 하드닝 재적용 (0011 규약)
revoke execute on function public.for_you_feed(uuid, timestamptz, int, int) from public, anon;
grant execute on function public.for_you_feed(uuid, timestamptz, int, int) to authenticated, service_role;
