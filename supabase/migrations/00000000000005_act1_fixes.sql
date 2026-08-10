-- Pawcket migration 0005: Act-1 갭 수정 (docs/03-analysis/pawcket.analysis.md)
-- ① pet_guardians RLS 치명 결함 ② 루틴 생성 경로 ③ comments blocks 필터
-- ④ 공동 보호자 프로필 조회 ⑤ reports 클라 placeholder 제거 ⑥ due_notifications 자정 wrap
-- ⑦ transfer_pet RPC

-- ============================================================
-- ① 치명 결함 수정: 임의 pet에 자신을 owner로 삽입 가능하던 정책 폐기.
--    pets 생성 + owner 등록 + 기본 루틴 시드를 단일 RPC로 원자화.
-- ============================================================
drop policy if exists guardians_insert_self_owner on public.pet_guardians;
drop policy if exists pets_insert_auth on public.pets;
-- 이제 pets INSERT·pet_guardians INSERT는 클라이언트 직접 불가 — create_pet/accept_invite RPC만.

create or replace function public.create_pet(
  p_name      text,
  p_species   text,
  p_birthdate date default null,
  p_weight_kg numeric default null,
  p_neutered  boolean default null
) returns public.pets
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_pet public.pets;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if p_species not in ('dog','cat') then
    raise exception 'invalid species' using errcode = 'P0001', hint = 'UNKNOWN';
  end if;

  insert into pets (name, species, birthdate, weight_kg, neutered)
  values (p_name, p_species, p_birthdate, p_weight_kg, p_neutered)
  returning * into v_pet;

  insert into pet_guardians (pet_id, user_id, role) values (v_pet.id, v_user, 'owner');

  -- ② 종별 기본 루틴 시드 (PRD 7.2 기본 루틴, 개인화는 편집으로)
  insert into pet_routines (pet_id, type, label, sort_order) values
    (v_pet.id, 'meal',  '식사',      0),
    (v_pet.id, 'water', '물 교체',   1),
    (v_pet.id, 'play',  '놀이',      4);
  if p_species = 'dog' then
    insert into pet_routines (pet_id, type, label, sort_order) values
      (v_pet.id, 'walk',        '산책',        2),
      (v_pet.id, 'brush_teeth', '양치',        3);
  else
    insert into pet_routines (pet_id, type, label, sort_order) values
      (v_pet.id, 'litter', '배변 공간 정리', 2),
      (v_pet.id, 'brush_teeth', '양치',      3);
  end if;

  return v_pet;
end $$;

-- ============================================================
-- ③ comments도 blocks 양방향 필터 상속 (Design §3.4)
-- ============================================================
drop policy if exists comments_select on public.comments;
create policy comments_select on public.comments
  for select using (
    (status = 'published'
      and not exists (select 1 from blocks b
                      where (b.blocker_id = auth.uid() and b.blocked_id = author_id)
                         or (b.blocker_id = author_id and b.blocked_id = auth.uid())))
    or author_id = auth.uid()
  );

-- ============================================================
-- ④ 공동 보호자의 표시 이름 조회 허용 ("OO님이 완료" UX — Design §5.2)
--    본인 외에는 같은 pet을 공유하는 guardian의 프로필만 조회 가능.
-- ============================================================
create policy profiles_select_coguardian on public.profiles
  for select using (
    exists (
      select 1 from pet_guardians g1
      join pet_guardians g2 on g1.pet_id = g2.pet_id
      where g1.user_id = auth.uid() and g2.user_id = profiles.user_id
    )
  );

-- ============================================================
-- ⑤ reports: 티어·SLA는 트리거가 산정 — 클라이언트가 값을 보내지 않도록 default 부여
-- ============================================================
alter table public.reports alter column tier set default 'T3';
alter table public.reports alter column sla_due_at set default now();

-- ============================================================
-- ⑥ due_notifications 자정 wrap-around 수정 (23:58 스케줄 vs 00:01 실행)
-- ============================================================
create or replace function public.due_notifications(p_window_minutes int default 5)
returns table (user_id uuid, token text, platform text, category text, pet_name text)
language sql security definer set search_path = public as $$
  select ns.user_id, pt.token, pt.platform, ns.category, p.name
  from notification_schedules ns
  join pets p on p.id = ns.pet_id and p.status = 'active'
  join profiles pr on pr.user_id = ns.user_id
  join push_tokens pt on pt.user_id = ns.user_id
  where ns.active
    and least(
      abs(extract(epoch from ((now() at time zone pr.timezone)::time - ns.fire_time))),
      86400 - abs(extract(epoch from ((now() at time zone pr.timezone)::time - ns.fire_time)))
    ) < p_window_minutes * 60
$$;
revoke execute on function public.due_notifications(int) from anon, authenticated;

-- ============================================================
-- ⑦ transfer_pet: 보호자 권한 이관 (Design §9.1 취지 확정)
--    - 대상은 이미 수락한 공동 guardian이어야 함 (앱 내 이관)
--    - 소유권 스왑 후 pet은 새 owner 기준 active 유지
--    - pets.status='transferred'는 "앱 밖 이전·파양"(구 owner 단독) 전용으로 유지
-- ============================================================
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
  if not exists (select 1 from pet_guardians
                 where pet_id = p_pet_id and user_id = p_to_user) then
    raise exception 'target must be an accepted guardian' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  update pet_guardians set role = 'owner' where pet_id = p_pet_id and user_id = p_to_user;
  update pet_guardians set role = 'family' where pet_id = p_pet_id and user_id = v_user;
end $$;
