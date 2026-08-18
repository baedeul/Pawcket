-- 0029 — 돌봄 알림(care_task)을 실제로 도달 가능하게 만든다 (pawcket-care P5)
--
-- 0027이 notification_schedules.category에 'care_task'를 추가했지만, 그 값으로는 행을
-- 만들 수 없었다: pet_id가 NOT NULL + FK(pets)이고 RLS가 is_guardian(pet_id)라
-- 길동물에는 걸 데가 없다. 스키마에 남아 있는 도달 불가 enum 값은 "된다"는 오해를
-- 부르는 함정이라, 여기서 경로를 연다.
--
-- 열되 좁게 연다 — 알림을 걸 수 있는 사람은 그 아이의 Contributor뿐이다(PRD v2.1 §10.3).
-- 지나가던 사람이 남의 급식 시간을 만들 수 있으면 그건 알림이 아니라 스팸이다.

-- ============================================================
-- 1. 주체 일반화 — pet XOR community_animal
-- ============================================================
alter table public.notification_schedules alter column pet_id drop not null;

alter table public.notification_schedules
  add column if not exists animal_id uuid references public.community_animals(id) on delete cascade;

-- 둘 다 null이거나 둘 다 채워진 행은 "어느 아이의 알림인지" 답할 수 없다.
alter table public.notification_schedules
  add constraint notification_schedules_subject_check
  check ((pet_id is not null) <> (animal_id is not null));

-- category와 주체의 짝도 못박는다. routine·care_schedule은 내 펫의 것이고,
-- care_task는 길동물의 것이다 — 섞이면 due_notifications의 조인이 조용히 빈다.
alter table public.notification_schedules
  add constraint notification_schedules_category_subject_check
  check (
    (category in ('routine', 'care_schedule') and pet_id is not null)
    or (category = 'care_task' and animal_id is not null)
  );

create index if not exists notification_schedules_animal
  on public.notification_schedules (animal_id) where animal_id is not null;

-- ============================================================
-- 2. RLS — 펫 분기는 그대로 두고 길동물 분기를 더한다
-- ============================================================
-- 정책 재정의는 교체다. 기존 조건을 그대로 옮겨 적지 않으면 펫 알림이 열린다.
drop policy if exists notif_own on public.notification_schedules;
create policy notif_own on public.notification_schedules
  for all
  using (
    user_id = auth.uid()
    and (
      (pet_id is not null and public.is_guardian(pet_id))
      or (animal_id is not null and public.is_caretaker(animal_id))
    )
  )
  with check (
    user_id = auth.uid()
    and (
      (pet_id is not null and public.is_guardian(pet_id))
      or (animal_id is not null and public.is_caretaker(animal_id))
    )
  );

-- ============================================================
-- 3. due_notifications — 길동물 분기 추가
-- ============================================================
-- 펫 쪽은 status='active'만 보낸다(추모 전환 시 중단, 0002). 길동물도 같은 규칙이
-- 필요하다: suspended(신고 킬스위치)·rescued·adopted·deceased·merged에 대고
-- "밥 줄 시간이에요"를 보내면 안 된다.
create or replace function public.due_notifications(p_window_minutes integer default 5)
returns table(user_id uuid, token text, platform text, category text, pet_name text)
language sql security definer set search_path = public as $$
  select ns.user_id, pt.token, pt.platform, ns.category,
         coalesce(p.name, a.name) as pet_name
  from notification_schedules ns
  join profiles pr on pr.user_id = ns.user_id
  join push_tokens pt on pt.user_id = ns.user_id
  left join pets p
    on p.id = ns.pet_id and p.status = 'active'
  left join community_animals a
    on a.id = ns.animal_id and a.status = 'active'
  where ns.active
    -- left join이라 상태가 안 맞는 행은 이름이 null로 남는다. 그 행을 여기서 떨군다
    -- (inner join 두 개로는 XOR 주체를 한 쿼리에 담을 수 없다).
    and coalesce(p.id, a.id) is not null
    and least(
      abs(extract(epoch from ((now() at time zone pr.timezone)::time - ns.fire_time))),
      86400 - abs(extract(epoch from ((now() at time zone pr.timezone)::time - ns.fire_time)))
    ) < p_window_minutes * 60
$$;

-- create or replace가 PUBLIC EXECUTE를 되살린다 (0011 규약) — 다시 조인다.
revoke execute on function public.due_notifications(integer) from public, anon, authenticated;
grant execute on function public.due_notifications(integer) to service_role;

-- ============================================================
-- 4. 길동물 종결·정지 시 알림 중단
-- ============================================================
-- 펫은 0002의 상태 전환 트리거가 notification_schedules.active를 끈다. 길동물에도
-- 같은 것이 있어야 한다 — due_notifications의 status 필터만으로는 "왜 안 오지"를
-- 사용자가 확인할 방법이 없고, 상태가 되돌아오면 죽은 알림이 되살아난다.
create or replace function public.tg_animal_notification_effects()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.status <> 'active' then
    update public.notification_schedules
       set active = false
     where animal_id = new.id and active;
  end if;
  return new;
end $$;

revoke execute on function public.tg_animal_notification_effects() from public, anon, authenticated;

drop trigger if exists tg_animal_notification_effects on public.community_animals;
create trigger tg_animal_notification_effects
  after update of status on public.community_animals
  for each row execute function public.tg_animal_notification_effects();

comment on column public.notification_schedules.animal_id is
  '길동물 돌봄 알림(care_task)의 대상. pet_id와 XOR — Contributor만 생성할 수 있다.';
