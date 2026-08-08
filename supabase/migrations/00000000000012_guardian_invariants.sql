-- 0012: 보호자 불변식 강제 (분석 v0.2 🔴 #2 · #3)
--
-- 문제 1 (transfer_pet 자기이관): p_to_user = auth.uid()로 호출하면 두 검사를 모두 통과한 뒤
--   role='owner' → role='family' 순으로 자기 자신을 덮어써 owner가 0명이 된다. 클라 복구 경로 없음.
-- 문제 2 (마지막 owner 자기삭제): guardians_delete_self 정책이 user_id = auth.uid()만 검사하고
--   pet_guardians에 트리거가 없어, 유일한 보호자가 자신을 삭제해 고아 pet을 만들 수 있다.
--
-- 불변식: status가 살아 있는 pet은 항상 owner를 정확히 1명 이상 갖는다.

-- ---------------------------------------------------------------------------
-- 1) transfer_pet — 자기이관 차단
-- ---------------------------------------------------------------------------
create or replace function public.transfer_pet(p_pet_id uuid, p_to_user uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
begin
  if not exists (select 1 from pet_guardians
                 where pet_id = p_pet_id and user_id = v_user and role = 'owner') then
    raise exception 'only owner can transfer' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  -- 자기 자신에게 이관하면 승격 직후 강등되어 owner가 사라진다
  if p_to_user = v_user then
    raise exception 'cannot transfer to self' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  if not exists (select 1 from pet_guardians
                 where pet_id = p_pet_id and user_id = p_to_user) then
    raise exception 'target must be an accepted guardian' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  update pet_guardians set role = 'owner' where pet_id = p_pet_id and user_id = p_to_user;
  update pet_guardians set role = 'family' where pet_id = p_pet_id and user_id = v_user;
end $$;

-- ---------------------------------------------------------------------------
-- 2) pet_guardians 삭제 가드 — 마지막 owner 보호
-- ---------------------------------------------------------------------------
-- 세 갈래로 처리한다.
--   (a) pet이 이미 사라진 경우(pets 삭제 cascade) → 통과. 불변식은 살아 있는 pet에만 적용된다.
--   (b) 남은 보호자가 있는 경우 → 가장 먼저 합류한 보호자에게 owner를 승계하고 통과.
--       계정 삭제 시 auth.users cascade가 공동 돌봄 pet의 owner 행을 지우는 경로가 여기 해당한다.
--       차단해 버리면 계정 삭제 자체가 실패하므로 승계가 유일하게 안전한 선택이다.
--   (c) 남은 보호자가 없는 경우 → 거부. 고아 pet이 되므로 pet을 먼저 삭제하거나 이관해야 한다.
--       (account-delete EF는 이 상황을 delete_sole_guardian_pets로 미리 제거한 뒤 cascade를 태운다)
create or replace function public.tg_pet_guardians_delete_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_heir uuid;
begin
  if not exists (select 1 from pets where id = old.pet_id) then
    return old; -- (a)
  end if;

  if old.role <> 'owner'
     or exists (select 1 from pet_guardians
                where pet_id = old.pet_id and user_id <> old.user_id and role = 'owner') then
    return old; -- 다른 owner가 남아 있으면 불변식이 유지된다
  end if;

  select user_id into v_heir
  from pet_guardians
  where pet_id = old.pet_id and user_id <> old.user_id
  order by created_at, user_id
  limit 1;

  if v_heir is null then
    raise exception 'cannot remove the last guardian of a pet'
      using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;

  update pet_guardians set role = 'owner'
  where pet_id = old.pet_id and user_id = v_heir; -- (b)
  return old;
end $$;

drop trigger if exists tg_pet_guardians_delete_guard on public.pet_guardians;
create trigger tg_pet_guardians_delete_guard
  before delete on public.pet_guardians
  for each row execute function public.tg_pet_guardians_delete_guard();

-- 트리거 함수는 트리거로만 실행된다 (0011 하드닝 규약).
-- public을 빼면 PUBLIC에 기본 부여된 EXECUTE가 남아 authenticated가 그대로 호출할 수 있다.
revoke execute on function public.tg_pet_guardians_delete_guard() from public, anon, authenticated;
