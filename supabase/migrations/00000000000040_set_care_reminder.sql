-- 0040: set_care_reminder — 돌봄 알림 교체를 한 트랜잭션으로 (외부 점검 #20, 2026-09-12)
--
-- 클라가 DELETE → INSERT 두 요청으로 알림을 바꿨다. 첫 요청만 성공하면 기존 알림이 사라진 채
-- 새 알림이 없다. 아이 하나에 알림 하나라는 규칙은 그대로(0029 — 부분 유니크를 걸면 펫 알림까지
-- 묶인다), 다만 지우고 넣는 일을 서버 함수 안에서 한 번에 한다. security invoker라 0029의
-- notif_own 정책(본인 행 + caretaker)이 그대로 적용된다 — 기록한 적 없는 아이면 42501.
-- p_fire_time이 null이면 해제만 한다.
create or replace function public.set_care_reminder(p_animal_id uuid, p_fire_time time)
returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  delete from notification_schedules
  where animal_id = p_animal_id and category = 'care_task' and user_id = auth.uid();
  if p_fire_time is not null then
    insert into notification_schedules (animal_id, user_id, category, fire_time)
    values (p_animal_id, auth.uid(), 'care_task', p_fire_time);
  end if;
end $$;

revoke execute on function public.set_care_reminder(uuid, time) from public, anon;
grant execute on function public.set_care_reminder(uuid, time) to authenticated, service_role;
