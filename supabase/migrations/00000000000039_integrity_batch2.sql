-- 0039: 서버 무결성 Batch 2 (외부 점검 #22 · #32 · #27, 2026-09-12)
--
-- ① profiles.timezone 검증 (#22): 무제약 text라 잘못된 값 하나가 due_notifications의
--    `at time zone`을 터뜨려 **모든 사용자**의 리마인더가 멈췄다. 트리거로 입력을 막고,
--    due_notifications는 사용자별 안전 변환(local_time_safe)으로 한 행이 전체를 못 죽이게 한다.
--    기존 행의 잘못된 값은 앱 기본값 'Asia/Seoul'로 보정한다.
-- ② reports 위조 차단 (#32): INSERT 정책이 reporter_id만 봤다 — status='actioned',
--    resolved_at을 클라가 넣어 큐를 우회할 수 있었다. triage 트리거가 status/resolved_at을
--    서버 소유로 강제하고, 정책도 같은 조건을 명시한다 (트리거는 BEFORE라 정책 검사 전에 정규화된다).
-- ③ create_post RPC (#27): posts INSERT 뒤 post_media INSERT가 실패하면 빈 게시물이 남았다.
--    두 삽입을 한 트랜잭션(security invoker — 기존 RLS 정책이 그대로 적용된다)으로 묶는다.
--    직접 INSERT 경로는 구버전 앱을 위해 정책과 함께 유지한다.

-- ============================================================
-- ① timezone
-- ============================================================
create or replace function public.is_valid_timezone(p_tz text)
returns boolean language plpgsql immutable set search_path = public as $$
begin
  if p_tz is null or p_tz = '' then return false; end if;
  perform timestamptz '2000-01-01 00:00:00+00' at time zone p_tz;
  return true;
exception when others then
  return false;
end $$;

-- 사용자 로컬 시각 — timezone이 깨져 있으면 UTC로 대체 (한 행이 전체 질의를 못 죽이게)
create or replace function public.local_time_safe(p_tz text)
returns time language plpgsql stable set search_path = public as $$
begin
  return (now() at time zone p_tz)::time;
exception when others then
  return (now() at time zone 'UTC')::time;
end $$;

update public.profiles set timezone = 'Asia/Seoul' where not public.is_valid_timezone(timezone);

create or replace function public.tg_profiles_timezone_check() returns trigger
language plpgsql set search_path = public as $$
begin
  if not public.is_valid_timezone(new.timezone) then
    raise exception 'invalid timezone' using errcode = 'P0001', hint = 'INVALID_TIMEZONE';
  end if;
  return new;
end $$;

drop trigger if exists profiles_timezone_check on public.profiles;
create trigger profiles_timezone_check
  before insert or update of timezone on public.profiles
  for each row execute function public.tg_profiles_timezone_check();

-- due_notifications 재정의 — 본문은 0032와 동일, 시각 계산만 local_time_safe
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
      abs(extract(epoch from (public.local_time_safe(pr.timezone) - ns.fire_time))),
      86400 - abs(extract(epoch from (public.local_time_safe(pr.timezone) - ns.fire_time)))
    ) < p_window_minutes * 60
$$;
revoke execute on function public.due_notifications(integer) from public, anon, authenticated;
grant execute on function public.due_notifications(integer) to service_role;
revoke execute on function public.local_time_safe(text) from public, anon;
grant execute on function public.local_time_safe(text) to authenticated, service_role;
revoke execute on function public.is_valid_timezone(text) from public, anon;
grant execute on function public.is_valid_timezone(text) to authenticated, service_role;

-- ============================================================
-- ② reports — status·resolved_at은 서버 소유
-- ============================================================
create or replace function public.tg_reports_triage() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- 클라가 무엇을 보내든 새 신고는 열린 상태로 시작한다 (#32)
  new.status := 'open';
  new.resolved_at := null;
  new.created_at := now();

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
    end if;
    -- 게이트 3에서 추가: 대상 계정 위치 접근 동결 (location_access_requests)
  end if;
  return new;
end $$;

drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports
  for insert with check (
    reporter_id = auth.uid()
    and status = 'open'
    and resolved_at is null
  );

-- ============================================================
-- ③ create_post — 게시물 + 미디어 원자 생성 (invoker: RLS 그대로)
-- ============================================================
create or replace function public.create_post(
  p_pet_id       uuid,
  p_body         text,
  p_kind         text default 'photo',
  p_challenge_id uuid default null,
  p_media        jsonb default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;

  insert into posts (actor_user_id, author_pet_id, body, kind, challenge_id)
  values (auth.uid(), p_pet_id, p_body, coalesce(p_kind, 'photo'), p_challenge_id)
  returning id into v_id;

  if p_media is not null then
    -- 여기서 정책 위반(남의 storage_path 등)이 나면 함수 전체가 롤백된다 — 빈 게시물 없음
    insert into post_media (post_id, storage_path, width, height, media_type, duration_seconds, poster_path)
    values (
      v_id,
      p_media->>'storage_path',
      (p_media->>'width')::int,
      (p_media->>'height')::int,
      coalesce(p_media->>'media_type', 'image'),
      (p_media->>'duration_seconds')::numeric,
      p_media->>'poster_path'
    );
  end if;

  return v_id;
end $$;

revoke execute on function public.create_post(uuid, text, text, uuid, jsonb) from public, anon;
grant execute on function public.create_post(uuid, text, text, uuid, jsonb) to authenticated, service_role;
