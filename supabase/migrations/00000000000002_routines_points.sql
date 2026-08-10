-- Pawcket migration 0002: 루틴·포인트·알림 스케줄 — 동시성 멱등성의 핵심
-- Design §3.2·§4 (complete_routine), PRD 7.2.1·13장

-- ============================================================
-- 루틴 정의
-- ============================================================
create table public.pet_routines (
  id          uuid primary key default gen_random_uuid(),
  pet_id      uuid not null references public.pets(id) on delete cascade,
  type        text not null check (type in
    ('meal','water','walk','litter','brush_teeth','grooming','play','medication','custom')),
  label       text,
  slot_scheme text not null default 'daily' check (slot_scheme in ('daily','per_time')),
  slots       jsonb,  -- per_time일 때 ["08:00","19:00"]
  active      boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  constraint per_time_needs_slots check (slot_scheme <> 'per_time' or jsonb_array_length(slots) > 0)
);

-- ============================================================
-- 루틴 기록 — ★ 유니크 제약이 가족 동시 체크 중복을 차단 (PRD 7.2.1)
-- ============================================================
create table public.routine_logs (
  id              uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,
  pet_id          uuid not null references public.pets(id) on delete cascade,
  routine_id      uuid not null references public.pet_routines(id) on delete cascade,
  slot_date       date not null,
  slot_key        text not null default 'daily',
  completed_by    uuid not null references auth.users(id),
  completed_at    timestamptz not null default now(),
  unique (pet_id, routine_id, slot_date, slot_key)
);

create index routine_logs_pet_date on public.routine_logs (pet_id, slot_date);

-- ============================================================
-- 포인트 원장 — ★ (source_type, source_id, reason) 유니크로 이중 적립 차단
-- ============================================================
create table public.point_transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  amount      int not null,
  reason      text not null,
  source_type text not null,
  source_id   uuid not null,
  created_at  timestamptz not null default now(),
  unique (source_type, source_id, reason)
);

create index point_tx_user on public.point_transactions (user_id, created_at desc);

-- ============================================================
-- 알림 스케줄 (memorial 자동 중단의 대상 — Design §3.3)
-- ============================================================
create table public.notification_schedules (
  id         uuid primary key default gen_random_uuid(),
  pet_id     uuid not null references public.pets(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  category   text not null check (category in ('routine','care_schedule')),
  ref_id     uuid,
  fire_time  time not null,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.push_tokens (
  user_id    uuid not null references auth.users(id) on delete cascade,
  token      text not null,
  platform   text not null check (platform in ('ios','android')),
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

-- memorial/transferred 전환 시 즉시 효과 (동일 트랜잭션 — Design §3.3)
create or replace function public.tg_pets_status_effects()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('memorial','transferred') and old.status = 'active' then
    update pet_routines set active = false where pet_id = new.id;
    update notification_schedules set active = false where pet_id = new.id;
  end if;
  if new.status = 'active' and old.status = 'memorial' then
    -- 7일 내 취소 복원: 루틴만 복원 (알림 스케줄은 사용자가 재설정)
    update pet_routines set active = true where pet_id = new.id;
  end if;
  return new;
end $$;

create trigger pets_status_effects
after update of status on public.pets
for each row execute function public.tg_pets_status_effects();

-- ============================================================
-- complete_routine RPC — 낙관적 UI·오프라인 재전송·가족 동시성의 단일 진입점
-- 반환: { log, is_new, completed_by }
-- ============================================================
create or replace function public.complete_routine(
  p_idempotency_key uuid,
  p_pet_id     uuid,
  p_routine_id uuid,
  p_slot_date  date,
  p_slot_key   text default 'daily'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_log routine_logs;
  v_points int := 10;  -- 기본 루틴 완료 보상 (PRD 13.1 '낮음')
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if not is_guardian(p_pet_id) then
    raise exception 'not a guardian' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  if exists (select 1 from pets where id = p_pet_id and status <> 'active') then
    raise exception 'pet is not active' using errcode = 'P0001', hint = 'INVALID_TRANSITION';
  end if;

  -- 1) 동일 키 재전송(오프라인 큐 재시도) 흡수
  select * into v_log from routine_logs where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('log', to_jsonb(v_log), 'is_new', false, 'completed_by', v_log.completed_by);
  end if;

  -- 2) 슬롯 단위 삽입 — 충돌 시(다른 가족이 먼저 완료) 기존 기록 반환
  insert into routine_logs (idempotency_key, pet_id, routine_id, slot_date, slot_key, completed_by)
  values (p_idempotency_key, p_pet_id, p_routine_id, p_slot_date, p_slot_key, v_user)
  on conflict (pet_id, routine_id, slot_date, slot_key) do nothing
  returning * into v_log;

  if v_log.id is null then
    select * into v_log from routine_logs
    where pet_id = p_pet_id and routine_id = p_routine_id
      and slot_date = p_slot_date and slot_key = p_slot_key;
    return jsonb_build_object('log', to_jsonb(v_log), 'is_new', false, 'completed_by', v_log.completed_by);
  end if;

  -- 3) 신규 기록 → 포인트 적립 (동일 트랜잭션, 원장 유니크로 재적립 차단)
  insert into point_transactions (user_id, amount, reason, source_type, source_id)
  values (v_user, v_points, 'routine_complete', 'routine_log', v_log.id)
  on conflict (source_type, source_id, reason) do nothing;

  return jsonb_build_object('log', to_jsonb(v_log), 'is_new', true, 'completed_by', v_user);
end $$;

-- 취소: 본인 기록 + 당일만. 포인트는 반대 원장(append)으로 회수
create or replace function public.undo_routine(p_log_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_log routine_logs;
begin
  select * into v_log from routine_logs where id = p_log_id;
  if not found or v_log.completed_by <> v_user then
    raise exception 'cannot undo' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  if v_log.completed_at < now() - interval '24 hours' then
    raise exception 'undo window passed' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  insert into point_transactions (user_id, amount, reason, source_type, source_id)
  values (v_user, -10, 'routine_undo', 'routine_log', v_log.id)
  on conflict (source_type, source_id, reason) do nothing;
  delete from routine_logs where id = p_log_id;
end $$;

-- ============================================================
-- RLS
-- ============================================================
alter table public.pet_routines enable row level security;
alter table public.routine_logs enable row level security;
alter table public.point_transactions enable row level security;
alter table public.notification_schedules enable row level security;
alter table public.push_tokens enable row level security;

create policy routines_guardian on public.pet_routines
  for all using (public.is_guardian(pet_id)) with check (public.is_guardian(pet_id));

-- routine_logs: guardian 조회. 쓰기는 RPC만(security definer) — INSERT/UPDATE 정책 없음
create policy routine_logs_select on public.routine_logs
  for select using (public.is_guardian(pet_id));

-- point_transactions: 본인 조회만. 쓰기는 RPC만
create policy point_tx_select_own on public.point_transactions
  for select using (user_id = auth.uid());

create policy notif_own on public.notification_schedules
  for all using (user_id = auth.uid() and public.is_guardian(pet_id))
  with check (user_id = auth.uid() and public.is_guardian(pet_id));

create policy push_tokens_own on public.push_tokens
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
