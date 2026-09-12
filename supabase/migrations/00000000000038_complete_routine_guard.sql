-- 0038: complete_routine 입력 검증 강화 (외부 점검 #13, 2026-09-12)
--
-- 0016까지의 검증은 "호출자가 p_pet_id의 보호자인가"뿐이었다. 그래서 보호자이기만 하면
--   · 남의 펫 루틴 id·비활성(삭제) 루틴 id를 자기 펫에 붙여 기록할 수 있었고,
--   · slot_key가 자유 문자열이라 'daily-1', 'daily-2' … 로 같은 루틴을 하루에 무한 완료,
--   · slot_date가 무제약이라 과거 날짜를 대량 삽입해 포인트·XP·스트릭을 farming할 수 있었다.
-- 유니크 (pet, routine, date, slot)은 **같은 값**의 중복만 막지, 값의 정당성은 못 막는다.
--
-- 규칙(모두 위반 시 P0001 + 아래 hint — 클라는 hint 있는 오류를 재시도하지 않고 폐기한다):
--   ① 루틴이 p_pet_id 소속이어야 한다 …………………………… FORBIDDEN
--   ② 루틴이 active여야 한다 ………………………………………… INVALID_TRANSITION (펫 비활성과 동일 부류)
--   ③ slot_key: daily 스킴은 'daily', per_time 스킴은 'per_time:HH:mm'이고 HH:mm이
--      루틴의 slots 배열 원소여야 한다 (클라 domain/routine-slots.ts와 같은 규칙) … FORBIDDEN
--   ④ slot_date는 current_date(UTC) ±3일 …………………………… FORBIDDEN
--      · 타임존을 profiles.timezone으로 보정하지 않는다 — 그 열은 아직 검증되지 않아(#22, 0039 예정)
--        잘못된 값이면 함수 전체가 죽는다. UTC ±3일은 지구상 어느 타임존의 "오늘·어제"도
--        포함하고, 오프라인 큐가 이틀 뒤 flush하는 경우까지 받는다. 실측 분포
--        (클라 계측 queue_item_dropped)를 본 뒤 창을 조일 수 있다.
--
-- 멱등키 재전송(①~④와 무관하게 이미 있는 로그)은 검증보다 먼저 흡수한다 — 기록된 뒤에
-- 루틴을 비활성화해도 큐 재전송이 오류를 내지 않게.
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
  v_routine pet_routines;
  v_points int := 10;  -- 기본 미션 완료 보상 (PRD 13.1 '낮음')
  v_xp int := 10;      -- pet 귀속 XP (PRD 13.1)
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

  -- 1) 동일 키 재전송(오프라인 큐 재시도) 흡수 — 검증보다 먼저
  select * into v_log from routine_logs where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('log', to_jsonb(v_log), 'is_new', false, 'completed_by', v_log.completed_by);
  end if;

  -- 2) 루틴 소속·활성 (①②)
  select * into v_routine from pet_routines where id = p_routine_id;
  if not found or v_routine.pet_id <> p_pet_id then
    raise exception 'routine does not belong to pet' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  if not v_routine.active then
    raise exception 'routine is not active' using errcode = 'P0001', hint = 'INVALID_TRANSITION';
  end if;

  -- 3) slot_key가 루틴 정의 안인지 (③)
  if v_routine.slot_scheme = 'daily' then
    if p_slot_key <> 'daily' then
      raise exception 'slot_key must be daily' using errcode = 'P0001', hint = 'FORBIDDEN';
    end if;
  elsif p_slot_key not like 'per_time:%'
     or not (coalesce(v_routine.slots, '[]'::jsonb) ? substr(p_slot_key, length('per_time:') + 1)) then
    raise exception 'slot_key not in routine slots' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;

  -- 4) 날짜 창 (④)
  if p_slot_date is null or abs(p_slot_date - current_date) > 3 then
    raise exception 'slot_date outside window' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;

  -- 5) 슬롯 단위 삽입 — 충돌 시(다른 가족이 먼저 완료) 기존 기록 반환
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

  -- 6) 신규 기록 → 포인트(user) + XP(pet) 동시 적립 (원장 유니크로 재적립 차단, XP 키는 0037)
  insert into point_transactions (user_id, amount, reason, source_type, source_id)
  values (v_user, v_points, 'routine_complete', 'routine_log', v_log.id)
  on conflict (source_type, source_id, reason) do nothing;

  insert into pet_xp_ledger (pet_id, amount, reason, source_type, source_id)
  values (p_pet_id, v_xp, 'mission_complete', 'routine_log', v_log.id)
  on conflict (pet_id, source_type, source_id, reason) do nothing;

  return jsonb_build_object('log', to_jsonb(v_log), 'is_new', true, 'completed_by', v_user);
end $$;

-- 하드닝 (0011 규약)
revoke execute on function public.complete_routine(uuid, uuid, uuid, date, text) from public, anon;
grant execute on function public.complete_routine(uuid, uuid, uuid, date, text) to authenticated, service_role;
