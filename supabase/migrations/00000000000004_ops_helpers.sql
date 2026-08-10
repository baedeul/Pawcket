-- Pawcket migration 0004: Edge Function 헬퍼 RPC (service role 전용)

-- 계정 삭제: 단독 guardian pets 정리 (account-delete EF — Design §6.3)
create or replace function public.delete_sole_guardian_pets(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from pets p
  where exists (select 1 from pet_guardians g
                where g.pet_id = p.id and g.user_id = p_user_id)
    and not exists (select 1 from pet_guardians g2
                    where g2.pet_id = p.id and g2.user_id <> p_user_id);
end $$;
revoke execute on function public.delete_sole_guardian_pets(uuid) from anon, authenticated;

-- 푸시 발송 대상 산출 (push-dispatch EF)
-- 각 사용자의 profiles.timezone 기준 현재 로컬 시각이 fire_time ±window 창에 들면 대상.
-- notification_schedules.active는 memorial 전환 트리거(0002)가 관리하므로 여기서 재검사 불필요하나
-- 방어적으로 pets.status='active'를 재확인한다.
create or replace function public.due_notifications(p_window_minutes int default 5)
returns table (user_id uuid, token text, platform text, category text, pet_name text)
language sql security definer set search_path = public as $$
  select ns.user_id, pt.token, pt.platform, ns.category, p.name
  from notification_schedules ns
  join pets p on p.id = ns.pet_id and p.status = 'active'
  join profiles pr on pr.user_id = ns.user_id
  join push_tokens pt on pt.user_id = ns.user_id
  where ns.active
    and abs(extract(epoch from (
          (now() at time zone pr.timezone)::time - ns.fire_time
        ))) < p_window_minutes * 60
$$;
revoke execute on function public.due_notifications(int) from anon, authenticated;
