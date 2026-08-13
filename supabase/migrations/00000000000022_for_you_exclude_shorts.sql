-- Pawcket migration 0022: 홈 피드에서 숏폼 제외 — Act-2
-- 흐름 07 실행이 드러낸 결함: kind='short' 게시물이 홈 For You에 사진 카드로 렌더된다
-- (video 미디어를 Image로 그려 회색 박스). 숏폼은 숏폼 탭에서 소비한다 (PRD v2.0 §7.3).
-- 팔로잉 세그먼트는 클라이언트 쿼리(.neq)로 같은 규칙을 적용한다.

create or replace function public.for_you_feed(
  p_pet_id uuid default null,
  p_before timestamptz default null,
  p_limit  int default 20
) returns setof public.posts
language sql stable
set search_path = public
as $$
  select p.*
  from posts p
  left join pet_public_profiles ap on ap.id = p.author_pet_id
  where p.status = 'published'
    and p.kind <> 'short'          -- Act-2: 숏폼은 숏폼 탭 전용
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
    p.created_at desc
  limit least(greatest(p_limit, 1), 50)
$$;

-- 하드닝 재적용 (0011 규약 — create or replace가 PUBLIC 실행권을 복원)
revoke execute on function public.for_you_feed(uuid, timestamptz, int) from public, anon;
grant execute on function public.for_you_feed(uuid, timestamptz, int) to authenticated, service_role;
