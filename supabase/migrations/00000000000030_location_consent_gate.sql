-- 0030 — 위치 조회에 법정 동의를 서버에서 요구한다 (pawcket-care P5)
--
-- Design §2가 find_nearby_animal_candidates의 에러로 CONSENT_REQUIRED(location 동의
-- 부재)를 명시했는데 구현에 없었다. 지금까지는 앱이 순서를 지켰을 뿐이다
-- (사전 설명 → consents.location → OS 권한 → 좌표). 클라이언트가 지키는 약속은
-- 클라이언트를 바꾸면 없어진다. 위치정보법 대응은 서버가 근거를 가져야 한다.
--
-- register_community_animal이 이 함수를 내부에서 부르므로 등록도 같은 문을 지난다 —
-- 등록 역시 사용자의 현재 위치를 쓰는 행위라 그게 맞다.

create or replace function public.has_location_consent()
returns boolean language sql stable security definer set search_path = public as
$$ select exists (
     select 1 from consents
     where user_id = auth.uid() and consent_type = 'location' and granted) $$;

revoke execute on function public.has_location_consent() from public, anon;
grant execute on function public.has_location_consent() to authenticated, service_role;

create or replace function public.find_nearby_animal_candidates(
  p_lat double precision,
  p_lng double precision,
  p_species text default null,
  p_radius_m int default 1000
)
returns table (
  animal_id uuid,
  handle text,
  name text,
  species text,
  approx_distance_m int,
  last_seen_at timestamptz,
  sighting_count int,
  media_path text
)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_cell extensions.geometry;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;

  -- 동의가 없으면 좌표를 받지도 쓰지도 않는다. 인자로 이미 넘어온 좌표는
  -- 여기서 버려진다 — 저장 경로(coords 테이블)는 등록·기록 RPC에만 있다.
  if not public.has_location_consent() then
    raise exception 'location consent required'
      using errcode = 'P0001', hint = 'CONSENT_REQUIRED';
  end if;

  v_cell := public.snap_to_cell(extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326));

  return query
  select a.id, a.handle::text, a.name, a.species,
         -- 셀 중심 간 거리 — 100m 단위로 뭉개 정밀도 역산을 막는다
         (round(extensions.ST_Distance(c.cell::extensions.geography,
                                       v_cell::extensions.geography) / 100.0) * 100)::int,
         a.last_seen_at, a.sighting_count, c.media_path
  from community_animals a
  join lateral (
    select s.snapped_geom as cell,
           (select m.storage_path from animal_media m
            where m.sighting_id = s.id order by m.created_at limit 1) as media_path
    from animal_sightings s
    where s.animal_id = a.id and s.snapped_geom is not null   -- 위치 없는 일상 글은 제외
    order by s.created_at desc
    limit 1
  ) c on true
  where a.status in ('active','inactive')
    and (p_species is null or a.species = p_species)
    and extensions.ST_DWithin(c.cell::extensions.geography,
                              v_cell::extensions.geography,
                              least(greatest(coalesce(p_radius_m, 1000), 100), 3000))
  order by extensions.ST_Distance(c.cell::extensions.geography, v_cell::extensions.geography)
  limit 10;
end $$;

-- create or replace가 PUBLIC EXECUTE를 되살린다 (0011 규약)
revoke execute on function public.find_nearby_animal_candidates(double precision, double precision, text, int)
  from public, anon;
grant execute on function public.find_nearby_animal_candidates(double precision, double precision, text, int)
  to authenticated, service_role;
