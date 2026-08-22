-- 0032: 길동물 공용 이름 = 자동 ID, 발견자가 적은 이름 = 개인 별명 (2026-08-23 사용자 결정)
--
-- 등록 화면의 "이름"은 사실 발견자 한 사람의 부름말이다. 그걸 공용 이름(name)으로 쓰면
-- 다른 발견자들이 Wiki 제안으로 바꿔야 하는 "공용" 축과 개인 축이 섞인다(V1.1 §3.2의
-- 두 축 분리 원칙). 그래서:
--   · 등록 시 community_animals.name 은 handle(= @animal_xxxxxxxxxx 또는 지정 handle)과 같게 둔다
--   · p_name(비어 있지 않고 handle과 다르면)은 등록자의 animal_aliases 행으로 들어간다
--   · 발견자는 어디서나 별명으로 본다 — 돌봄 알림(due_notifications)의 pet_name도
--     수신자 본인의 별명을 우선한다
-- 함수 재정의는 교체다 — 0026·0029 본문을 그대로 옮기고 해당 줄만 바꿨다.

create or replace function public.register_community_animal(
  p_name          text,
  p_species       text,
  p_lat           double precision,
  p_lng           double precision,
  p_idempotency_key uuid,
  p_reviewed_ids  uuid[] default '{}',
  p_dog_report_ack boolean default false,
  p_handle        text default null,
  p_sex           text default 'unknown',
  p_neutered      text default 'unknown',
  p_features_text text default null,
  p_area_label    text default null,
  p_note          text default null,
  p_media_paths   text[] default '{}'
) returns public.community_animals
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_user    uuid := auth.uid();
  v_animal  public.community_animals;
  v_handle  text;
  v_alias   text;
  v_exists  uuid;
  v_sighting uuid;
  v_candidates int;
  v_path    text;
  v_geom    extensions.geometry;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if p_species not in ('dog','cat') then
    raise exception 'invalid species' using errcode = 'P0001', hint = 'UNKNOWN';
  end if;

  -- 멱등: 같은 키로 재호출하면 기존 결과를 돌려준다 (오프라인 큐 재전송)
  select a.* into v_animal
  from community_animals a
  join animal_sightings s on s.animal_id = a.id
  where s.idempotency_key = p_idempotency_key;
  if found then
    return v_animal;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  perform check_rate_limit('animal_register', 5, interval '24 hours');

  v_geom := extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326);

  -- ★ 사전 중복 비교 강제: 주변에 후보가 있는데 검토하지 않았으면 등록 거부
  select count(*) into v_candidates
  from find_nearby_animal_candidates(p_lat, p_lng, p_species, 1000) c
  where not (c.animal_id = any (coalesce(p_reviewed_ids, '{}')));
  if v_candidates > 0 then
    raise exception 'nearby candidates must be reviewed first'
      using errcode = 'P0001', hint = 'DUPLICATE_REVIEW_REQUIRED';
  end if;

  -- 강아지는 지자체 신고 안내가 건너뛸 수 없는 필수 단계다 (v1.1 §10.6)
  if p_species = 'dog' and not coalesce(p_dog_report_ack, false) then
    raise exception 'dog report acknowledgement required'
      using errcode = 'P0001', hint = 'CONSENT_REQUIRED';
  end if;

  -- handle: pets와 community_animals 두 네임스페이스 모두 검사
  v_handle := nullif(lower(trim(p_handle)), '');
  if v_handle is not null and v_handle !~ '^[a-z0-9_.]{3,30}$' then
    raise exception 'invalid handle format' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end if;
  if v_handle is null then
    v_handle := 'animal_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  end if;
  perform pg_advisory_xact_lock(hashtext('pawcket_handle'));
  if exists (select 1 from pets where handle = v_handle::extensions.citext)
     or exists (select 1 from community_animals where handle = v_handle::extensions.citext) then
    raise exception 'handle taken' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end if;

  -- ★ 공용 이름 = handle. 발견자가 적은 이름은 아래에서 그 사람의 별명이 된다.
  insert into community_animals (
    handle, name, species, sex, neutered, features_text, area_label,
    first_discoverer_id,
    dog_report_acknowledged_at)
  values (
    v_handle::extensions.citext, v_handle, p_species,
    coalesce(p_sex,'unknown'), coalesce(p_neutered,'unknown'),
    p_features_text, p_area_label, v_user,
    case when p_species = 'dog' then now() else null end)
  returning * into v_animal;

  -- 첫 목격 기록 + 정확 좌표 (분리 저장) — contributor 등재 트리거가 여기서 돈다
  insert into animal_sightings (animal_id, user_id, kind, note, snapped_geom,
                                idempotency_key, batch_key)
  values (v_animal.id, v_user, 'sighted', p_note, v_geom, p_idempotency_key, p_idempotency_key)
  returning id into v_sighting;

  insert into animal_sighting_coords (sighting_id, geom)
  values (v_sighting, extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326)::extensions.geography);

  foreach v_path in array coalesce(p_media_paths, '{}') loop
    if v_path not like v_user::text || '/%' then
      raise exception 'invalid media path' using errcode = 'P0001', hint = 'MEDIA_REJECTED';
    end if;
    insert into animal_media (sighting_id, storage_path) values (v_sighting, v_path);
  end loop;

  -- 검토한 후보들과 'different' 라벨 축적 (자동 병합은 하지 않는다 — 라벨만)
  foreach v_exists in array coalesce(p_reviewed_ids, '{}') loop
    insert into duplicate_candidates (animal_a, animal_b, labeled_by, label)
    values (least(v_animal.id, v_exists), greatest(v_animal.id, v_exists), v_user, 'different')
    on conflict do nothing;
  end loop;

  -- ★ 발견자의 이름 → 개인 별명 (나만 보인다). handle과 같거나 비어 있으면 건너뛴다.
  v_alias := left(trim(coalesce(p_name, '')), 30);
  if v_alias <> '' and lower(v_alias) <> v_handle then
    insert into animal_aliases (user_id, animal_id, alias)
    values (v_user, v_animal.id, v_alias)
    on conflict (user_id, animal_id) do update set alias = excluded.alias, updated_at = now();
  end if;

  -- 트리거(카운터·last_seen_at) 반영분을 다시 읽는다
  select * into v_animal from community_animals c where c.id = v_animal.id;
  return v_animal;
end $$;

-- 돌봄 알림 — 수신자 본인의 별명을 우선한다 (없으면 공용 이름)
create or replace function public.due_notifications(p_window_minutes integer default 5)
returns table(user_id uuid, token text, platform text, category text, pet_name text)
language sql security definer set search_path = public as $$
  select ns.user_id, pt.token, pt.platform, ns.category,
         coalesce(p.name, al.alias, a.name) as pet_name
  from notification_schedules ns
  join profiles pr on pr.user_id = ns.user_id
  join push_tokens pt on pt.user_id = ns.user_id
  left join pets p
    on p.id = ns.pet_id and p.status = 'active'
  left join community_animals a
    on a.id = ns.animal_id and a.status = 'active'
  left join animal_aliases al
    on al.animal_id = a.id and al.user_id = ns.user_id
  where ns.active
    and coalesce(p.id, a.id) is not null
    and least(
      abs(extract(epoch from ((now() at time zone pr.timezone)::time - ns.fire_time))),
      86400 - abs(extract(epoch from ((now() at time zone pr.timezone)::time - ns.fire_time)))
    ) < p_window_minutes * 60
$$;
revoke execute on function public.due_notifications(integer) from public, anon, authenticated;
grant execute on function public.due_notifications(integer) to service_role;
