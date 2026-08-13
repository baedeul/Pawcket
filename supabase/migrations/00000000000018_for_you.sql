-- Pawcket migration 0018: For You 휴리스틱 피드 — Animal SNS 전환 P3
-- Design v2.0 §3.2·§4, PRD v2.0 §7.1·§23.4
--
-- ML 없는 Postgres 휴리스틱. security **invoker** — posts RLS(posts_select)가 차단·상태
-- 필터를 그대로 수행하므로 definer가 필요 없다. 작성 펫 속성은 pets가 아니라
-- pet_public_profiles 뷰로 읽는다(pets RLS는 guardian 한정이라 invoker로는 타인 행이 안 보인다).
--
-- 페이지네이션: 점수 정렬 + created_at 커서. 점수순 정렬에 시간 커서를 섞으면
-- 2페이지부터는 근사치다(커서보다 새 글은 제외) — V1 허용 트레이드오프, 첫 페이지가 주 표면.
-- 성능 전환 기준: 피드 p95 1.5s 초과 또는 posts 10만 행 → materialized view 사전 계산.
--
-- 가중치는 함수 내 상수 — 운영 튜닝은 마이그레이션 단위로 갱신한다 (Design §11.3).

create or replace function public.for_you_feed(
  p_pet_id uuid default null,          -- 활성 펫 (null = 펫 미등록 계정: 개인화 없이 동작)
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
    and (p_before is null or p.created_at < p_before)
  order by
    ( -- 최신성: 36시간 반감 지수 감쇠
      exp(-extract(epoch from (now() - p.created_at)) / 129600.0)
      -- 참여도: 댓글이 좋아요보다 무겁다
      + 0.3 * ln(1 + p.like_count)
      + 0.6 * ln(1 + p.comment_count)
      -- 종 매칭: 활성 펫과 같은 종 부스트
      + case when p_pet_id is not null
                  and ap.species = (select species from pets where id = p_pet_id)
             then 0.5 else 0 end
      -- 공식 계정·운영 큐레이션 부스트 (빈 피드 금지 — PRD §7.1)
      + case when coalesce(ap.is_official, false) or p.featured then 0.8 else 0 end
      -- 팔로우 가산
      + case when p_pet_id is not null and exists (
               select 1 from follows f
               where f.follower_pet_id = p_pet_id and f.followee_pet_id = p.author_pet_id)
             then 0.4 else 0 end
    ) desc,
    p.created_at desc
  limit least(greatest(p_limit, 1), 50)
$$;

-- 하드닝 (0011 규약)
revoke execute on function public.for_you_feed(uuid, timestamptz, int) from public, anon;
grant execute on function public.for_you_feed(uuid, timestamptz, int) to authenticated, service_role;
