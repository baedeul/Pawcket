-- 0037: pet_xp_ledger 유니크키에 pet_id 추가 (외부 점검 #17, 2026-09-12)
--
-- 0016의 unique (source_type, source_id, reason)은 "같은 원천에서 두 번 적립 금지"를
-- 뜻했지만, source_id가 챌린지 id인 challenge_join은 **펫이 달라도 같은 원천**이 된다.
-- 한 계정이 두 펫으로 같은 챌린지에 참가하면 두 번째 펫의 참가 XP가 조용히 사라졌다
-- (join_challenge의 on conflict do nothing). 원장 행은 펫 귀속이므로 키에 pet_id가 들어가야 한다.
-- routine_log 원천은 log 자체가 (pet, routine, date, slot) 단위라 실질 변화 없음 —
-- 다만 plpgsql의 on conflict (열 목록)은 실행 시점에 일치하는 유니크 인덱스를 찾으므로
-- 세 RPC의 절을 모두 새 키로 맞춘다 (complete_routine은 0038에서 검증 강화와 함께 재정의).
--
-- 데이터 보정: 참가 행은 있는데 원장에 challenge_join이 없는 (펫, 챌린지) 조합에
-- join_xp를 소급 적립한다. 멱등 — 재실행해도 새 키가 중복을 막는다.

do $$
declare
  v_name text;
begin
  -- 사전 확인: 새 키 기준 중복이 있으면 중단 (옛 키가 더 엄격했으므로 있을 수 없다)
  if exists (
    select 1 from public.pet_xp_ledger
    group by pet_id, source_type, source_id, reason having count(*) > 1
  ) then
    raise exception 'pet_xp_ledger has duplicates under the new key';
  end if;

  select conname into v_name
  from pg_constraint
  where conrelid = 'public.pet_xp_ledger'::regclass
    and contype = 'u'
    -- conkey는 정의 순서(source_type, source_id, reason)라 집합으로 비교한다
    and (select array_agg(k order by k) from unnest(conkey) k) = (
      select array_agg(attnum order by attnum)
      from pg_attribute
      where attrelid = 'public.pet_xp_ledger'::regclass
        and attname in ('source_type', 'source_id', 'reason')
    );
  if v_name is not null then
    execute format('alter table public.pet_xp_ledger drop constraint %I', v_name);
  end if;
end $$;

alter table public.pet_xp_ledger
  add constraint pet_xp_ledger_pet_source_reason_key
  unique (pet_id, source_type, source_id, reason);

-- 소급 적립 — 참가는 했지만 원장이 비어 있는 펫 (옛 키가 삼킨 두 번째 펫)
insert into public.pet_xp_ledger (pet_id, amount, reason, source_type, source_id, created_at)
select cp.pet_id, c.join_xp, 'challenge_join', 'challenge', c.id, cp.joined_at
from public.challenge_participants cp
join public.challenges c on c.id = cp.challenge_id
where c.join_xp <> 0
  and not exists (
    select 1 from public.pet_xp_ledger l
    where l.pet_id = cp.pet_id and l.source_type = 'challenge'
      and l.source_id = c.id and l.reason = 'challenge_join'
  )
on conflict (pet_id, source_type, source_id, reason) do nothing;

-- ============================================================
-- join_challenge — on conflict 절만 새 키로 (본문은 0017과 동일)
-- ============================================================
create or replace function public.join_challenge(p_challenge_id uuid, p_pet_id uuid)
returns public.challenge_participants
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_challenge public.challenges;
  v_row public.challenge_participants;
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

  select * into v_challenge from challenges where id = p_challenge_id;
  if not found then
    raise exception 'challenge not found' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if v_challenge.status <> 'active' or now() < v_challenge.starts_at or now() >= v_challenge.ends_at then
    raise exception 'challenge closed' using errcode = 'P0001', hint = 'CHALLENGE_CLOSED';
  end if;

  -- 멱등 참가: 재참가 시 기존 행 반환 (XP 재지급 없음 — 원장 유니크 이중 방어)
  insert into challenge_participants (challenge_id, pet_id, actor_user_id)
  values (p_challenge_id, p_pet_id, v_user)
  on conflict (challenge_id, pet_id) do nothing
  returning * into v_row;

  if v_row.challenge_id is null then
    select * into v_row from challenge_participants
    where challenge_id = p_challenge_id and pet_id = p_pet_id;
    return v_row;
  end if;

  insert into pet_xp_ledger (pet_id, amount, reason, source_type, source_id)
  values (p_pet_id, v_challenge.join_xp, 'challenge_join', 'challenge', p_challenge_id)
  on conflict (pet_id, source_type, source_id, reason) do nothing;

  return v_row;
end $$;

-- ============================================================
-- undo_routine — on conflict 절만 새 키로 (본문은 0016과 동일)
-- ============================================================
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
  insert into pet_xp_ledger (pet_id, amount, reason, source_type, source_id)
  values (v_log.pet_id, -10, 'mission_undo', 'routine_log', v_log.id)
  on conflict (pet_id, source_type, source_id, reason) do nothing;
  delete from routine_logs where id = p_log_id;
end $$;

-- 하드닝 (0011 규약)
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.join_challenge(uuid, uuid)',
    'public.undo_routine(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;
