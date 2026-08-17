-- Pawcket migration 0027: 돌봄 기록·Wiki 수정·신고 킬스위치 — pawcket-care P2
-- Design: docs/02-design/features/pawcket-care.design.md §1.5·§2·§3
-- PRD v2.1 §10.5(상태 기반 급식 중복 방지)·§10.6(Wiki식 정보 수정)·§17.1(신고)
--
-- 이 마이그레이션의 원칙: Pawcket은 의료적 판단을 하지 않는다. 중복 급식은 "차단"이 아니라
-- "정보 공유로 줄인다" — 경고를 보여주고, 그래도 기록하겠다면 허용한다.

-- ============================================================
-- animal_info_edits — Wiki식 정보 수정 (PRD §10.6)
-- 즉시 수정 불가: 제안 → 다른 Contributor 승인 → 반영.
-- ============================================================
create table public.animal_info_edits (
  id          uuid primary key default gen_random_uuid(),
  animal_id   uuid not null references public.community_animals(id) on delete cascade,
  field       text not null check (field in ('name','sex','neutered','features_text','area_label')),
  old_value   text,
  new_value   text,
  status      text not null default 'pending' check (status in ('pending','applied','rejected')),
  proposed_by uuid references auth.users(id) on delete set null,
  resolved_by uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  -- 자기 승인 금지를 DB 레벨에서 (RPC 검사와 이중 방어)
  constraint animal_info_edits_no_self_approve
    check (resolved_by is null or proposed_by is null or resolved_by <> proposed_by)
);

-- 같은 필드에 pending 제안은 하나만 (동시 제안 충돌 방지)
create unique index animal_info_edits_one_pending
  on public.animal_info_edits (animal_id, field) where status = 'pending';

create index animal_info_edits_animal on public.animal_info_edits (animal_id, status);

alter table public.animal_info_edits enable row level security;

-- 제안 목록은 그 동물의 Contributor 서클에서만 (편향·어뷰징 방지)
create policy animal_info_edits_select on public.animal_info_edits
  for select using (public.is_caretaker(animal_id));

-- ============================================================
-- RPC: log_care — 상태 기반 중복 안내 (PRD §10.5)
--
-- 예외로 거절하지 않고 "기록하지 않았다 + 왜"를 값으로 돌려준다:
--   · 예외는 트랜잭션을 되감아 구조화된 정보(최근 기록자·경과 시간)를 실을 수 없다
--   · 클라이언트는 반환값으로 경고 시트를 띄우고 p_force := true로 재호출한다
-- ※ Design §2는 이를 soft 에러(CARE_RECENTLY_LOGGED)로 적었다 — 구현이 정본이며
--   설계 문서를 역동기화한다(경고를 값으로 전달하는 편이 정보 손실이 없다).
-- ============================================================
create or replace function public.log_care(
  p_animal_id uuid,
  p_kind      text,
  p_idempotency_key uuid,
  p_lat       double precision default null,
  p_lng       double precision default null,
  p_force     boolean default false
) returns table (
  logged            boolean,
  recent_recorder   text,
  recent_minutes_ago int
)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_user   uuid := auth.uid();
  v_status text;
  v_recent animal_sightings%rowtype;
  v_handle text;
  v_geom   extensions.geometry;
  v_sighting uuid;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if p_kind not in ('fed','watered','med','sighted') then
    raise exception 'invalid care kind' using errcode = 'P0001', hint = 'UNKNOWN';
  end if;

  select status into v_status from community_animals where id = p_animal_id;
  if v_status is null then
    raise exception 'animal not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_status = 'suspended' then
    raise exception 'animal suspended' using errcode = 'P0001', hint = 'ANIMAL_SUSPENDED';
  end if;
  if v_status not in ('active','inactive') then
    raise exception 'animal not active' using errcode = 'P0001', hint = 'ANIMAL_NOT_ACTIVE';
  end if;

  -- 멱등: 같은 키가 이미 있으면 기록된 것으로 응답 (오프라인 재전송)
  if exists (select 1 from animal_sightings where idempotency_key = p_idempotency_key) then
    return query select true, null::text, null::int;
    return;
  end if;

  -- 최근 90분 내 같은 종류의 기록이 있으면, 강제하지 않는 한 기록하지 않고 알린다
  select * into v_recent from animal_sightings s
  where s.animal_id = p_animal_id and s.kind = p_kind
    and s.created_at > now() - interval '90 minutes'
  order by s.created_at desc limit 1;

  if found and not coalesce(p_force, false) then
    select p.handle into v_handle from profiles p where p.user_id = v_recent.user_id;
    return query select
      false,
      v_handle,
      (extract(epoch from (now() - v_recent.created_at)) / 60)::int;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  perform check_rate_limit('animal_care', 60, interval '24 hours');

  if p_lat is not null and p_lng is not null then
    v_geom := extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326);
  else
    -- 돌봄 기록은 위치가 존재 이유다 — 좌표가 없으면 그 동물의 최근 셀을 승계한다
    select s.snapped_geom into v_geom from animal_sightings s
    where s.animal_id = p_animal_id and s.snapped_geom is not null
    order by s.created_at desc limit 1;
    if v_geom is null then
      raise exception 'location required for care log' using errcode = 'P0001', hint = 'UNKNOWN';
    end if;
  end if;

  insert into animal_sightings (animal_id, user_id, kind, snapped_geom, idempotency_key, batch_key)
  values (p_animal_id, v_user, p_kind, v_geom, p_idempotency_key, p_idempotency_key)
  returning id into v_sighting;

  if p_lat is not null and p_lng is not null then
    insert into animal_sighting_coords (sighting_id, geom)
    values (v_sighting,
            extensions.ST_SetSRID(extensions.ST_Point(p_lng, p_lat), 4326)::extensions.geography);
  end if;

  return query select true, null::text, null::int;
end $$;

revoke execute on function public.log_care(uuid, text, uuid, double precision, double precision, boolean)
  from public, anon;
grant execute on function public.log_care(uuid, text, uuid, double precision, double precision, boolean)
  to authenticated, service_role;

-- ============================================================
-- RPC: propose_info_edit / resolve_info_edit — Wiki (PRD §10.6)
-- ============================================================
create or replace function public.propose_info_edit(
  p_animal_id uuid,
  p_field     text,
  p_new_value text
) returns public.animal_info_edits
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_old  text;
  v_edit public.animal_info_edits;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if not is_caretaker(p_animal_id) then
    raise exception 'not a contributor' using errcode = 'P0001', hint = 'NOT_CONTRIBUTOR';
  end if;

  perform check_rate_limit('animal_info_edit', 10, interval '24 hours');

  execute format('select %I::text from community_animals where id = $1', p_field)
    into v_old using p_animal_id;

  begin
    insert into animal_info_edits (animal_id, field, old_value, new_value, proposed_by)
    values (p_animal_id, p_field, v_old, p_new_value, v_user)
    returning * into v_edit;
  exception when unique_violation then
    raise exception 'a pending proposal already exists for this field'
      using errcode = 'P0001', hint = 'EDIT_CONFLICT';
  end;
  return v_edit;
end $$;

revoke execute on function public.propose_info_edit(uuid, text, text) from public, anon;
grant execute on function public.propose_info_edit(uuid, text, text) to authenticated, service_role;

create or replace function public.resolve_info_edit(p_edit_id uuid, p_approve boolean)
returns public.animal_info_edits
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_edit public.animal_info_edits;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;

  select * into v_edit from animal_info_edits where id = p_edit_id for update;
  if not found then
    raise exception 'edit not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_edit.status <> 'pending' then
    raise exception 'edit already resolved' using errcode = 'P0001', hint = 'EDIT_CONFLICT';
  end if;
  if not is_caretaker(v_edit.animal_id) then
    raise exception 'not a contributor' using errcode = 'P0001', hint = 'NOT_CONTRIBUTOR';
  end if;
  -- 제안자 본인은 승인할 수 없다 (PRD §10.6 — 다른 발견자의 확인이 있어야 반영)
  if v_edit.proposed_by = v_user then
    raise exception 'proposer cannot approve own edit'
      using errcode = 'P0001', hint = 'SELF_APPROVE_FORBIDDEN';
  end if;

  update animal_info_edits
  set status = case when p_approve then 'applied' else 'rejected' end,
      resolved_by = v_user, resolved_at = now()
  where id = p_edit_id
  returning * into v_edit;

  if p_approve then
    execute format('update community_animals set %I = $1, updated_at = now() where id = $2', v_edit.field)
      using v_edit.new_value, v_edit.animal_id;
  end if;
  return v_edit;
end $$;

revoke execute on function public.resolve_info_edit(uuid, boolean) from public, anon;
grant execute on function public.resolve_info_edit(uuid, boolean) to authenticated, service_role;

-- ============================================================
-- RPC: label_duplicate — 중복 판정 라벨 축적 (병합은 하지 않는다)
-- ============================================================
create or replace function public.label_duplicate(p_a uuid, p_b uuid, p_same boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if p_a = p_b then
    raise exception 'cannot label an animal against itself'
      using errcode = 'P0001', hint = 'UNKNOWN';
  end if;
  if not exists (select 1 from community_animals where id = p_a)
     or not exists (select 1 from community_animals where id = p_b) then
    raise exception 'animal not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;

  perform check_rate_limit('animal_dup_label', 50, interval '24 hours');

  insert into duplicate_candidates (animal_a, animal_b, labeled_by, label)
  values (least(p_a, p_b), greatest(p_a, p_b), v_user,
          case when p_same then 'same' else 'different' end)
  on conflict (animal_a, animal_b, labeled_by) where labeled_by is not null
  do update set label = excluded.label, created_at = now();
end $$;

revoke execute on function public.label_duplicate(uuid, uuid, boolean) from public, anon;
grant execute on function public.label_duplicate(uuid, uuid, boolean) to authenticated, service_role;

-- ============================================================
-- RPC: join_care_team — Contributor 등재 (V1: 자율 참여, 정식 승인 절차는 V2)
-- ============================================================
create or replace function public.join_care_team(p_animal_id uuid)
returns public.animal_contributors
language plpgsql security definer set search_path = public as $$
declare
  v_user   uuid := auth.uid();
  v_status text;
  v_row    public.animal_contributors;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  select status into v_status from community_animals where id = p_animal_id;
  if v_status is null then
    raise exception 'animal not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_status = 'suspended' then
    raise exception 'animal suspended' using errcode = 'P0001', hint = 'ANIMAL_SUSPENDED';
  end if;
  if v_status not in ('active','inactive') then
    raise exception 'animal not active' using errcode = 'P0001', hint = 'ANIMAL_NOT_ACTIVE';
  end if;

  insert into animal_contributors (animal_id, user_id)
  values (p_animal_id, v_user)
  on conflict (animal_id, user_id) do update set animal_id = excluded.animal_id
  returning * into v_row;

  -- 신규 등재면 카운터 반영 (기록 트리거와 같은 규약)
  if v_row.sighting_count = 0 and v_row.tier = 'contributor' then
    update community_animals set contributor_count = contributor_count + 1
    where id = p_animal_id
      and not exists (select 1 from animal_sightings s
                      where s.animal_id = p_animal_id and s.user_id = v_user);
  end if;
  return v_row;
end $$;

revoke execute on function public.join_care_team(uuid) from public, anon;
grant execute on function public.join_care_team(uuid) to authenticated, service_role;

-- ============================================================
-- 상태 가드 보완 — 킬스위치는 "운영자"가 아니라 "시스템"이 건다
--
-- 0026의 가드는 suspended 진입을 service_role로만 허용했는데, 실제 킬스위치는
-- 사용자의 T1 신고가 트리거 안에서 거는 시스템 동작이다. 중첩 트리거 깊이는
-- 클라이언트가 위조할 수 없으므로(직접 UPDATE는 depth 1, 트리거 경유는 2 이상)
-- 이걸 시스템 경로의 신호로 쓴다. GUC 플래그보다 위조 표면이 작다.
-- ============================================================
create or replace function public.tg_community_animals_status_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  v_is_service boolean := coalesce(
    current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role', false)
    or auth.uid() is null;
  -- 트리거 안에서 걸린 전이(= 신고 킬스위치)는 시스템 경로다
  v_is_system boolean := pg_trigger_depth() > 1;
begin
  if old.status = new.status then
    return new;
  end if;

  if new.status in ('merged','suspended') or old.status = 'suspended' then
    if not (v_is_service or (new.status = 'suspended' and v_is_system)) then
      raise exception 'operator-managed transition: % -> %', old.status, new.status
        using errcode = 'P0001', hint = 'FORBIDDEN';
    end if;
    if new.status = 'merged' and new.merged_into_id is null then
      raise exception 'merged requires merged_into_id'
        using errcode = 'P0001', hint = 'INVALID_TRANSITION';
    end if;
    new.status_changed_at := now();
    return new;
  end if;

  if old.status in ('active','inactive')
     and new.status in ('active','inactive','rescued','adopted','deceased') then
    new.status_changed_at := now();
    return new;
  end if;

  raise exception 'invalid community animal status transition: % -> %', old.status, new.status
    using errcode = 'P0001', hint = 'INVALID_TRANSITION';
end $$;

revoke execute on function public.tg_community_animals_status_guard() from public, anon, authenticated;

-- ============================================================
-- 신고 킬스위치 (PRD §17.1 T1 — 0003 tg_reports_triage의 예약 훅 자리)
-- T1(위치 노출·독극물·학대 진행)이 접수되면 즉시 위치 공개를 멈춘다.
-- community_animal_cards가 suspended면 위치·area_label을 마스킹하고,
-- animal_care_log는 아예 제외한다 (0026).
-- ============================================================
alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post','comment','user','pet','community_animal'));

create or replace function public.tg_reports_triage() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.tier := report_tier_for(new.reason_code);
  new.sla_due_at := now() + case new.tier
    when 'T1' then interval '1 hour'
    when 'T2' then interval '24 hours'
    else interval '72 hours' end;

  if new.tier = 'T1' then
    if new.target_type = 'post' then
      update posts set status = 'hidden_pending'
      where id = new.target_id and status = 'published';
    elsif new.target_type = 'comment' then
      update comments set status = 'hidden_pending'
      where id = new.target_id and status = 'published';
    elsif new.target_type = 'community_animal' then
      -- 0027: 위치 접근 즉시 동결 (게이트 3 예약 훅의 실현)
      update community_animals set status = 'suspended'
      where id = new.target_id and status in ('active','inactive');
    end if;
  end if;
  return new;
end $$;

revoke execute on function public.tg_reports_triage() from public, anon, authenticated;

-- ============================================================
-- 돌봄 일정 알림 카테고리 (0002 notification_schedules 확장)
-- ============================================================
alter table public.notification_schedules drop constraint notification_schedules_category_check;
alter table public.notification_schedules add constraint notification_schedules_category_check
  check (category in ('routine','care_schedule','care_task'));
