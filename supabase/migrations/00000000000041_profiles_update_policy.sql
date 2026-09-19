-- 0041: profiles_update_own 정책의 자기 참조 재귀 제거 (2026-09-20, 0039 pgTAP 28 작성 중 발견)
--
-- 0001의 WITH CHECK가 `birthdate = (select birthdate from profiles p2 where …)`로 profiles를
-- 다시 읽는다. RLS 아래에서 그 서브쿼리에 다시 profiles 정책이 걸려 42P17
-- "infinite recursion detected in policy"가 난다 — authenticated 역할의 UPDATE는 전부 실패했다.
-- 앱이 profiles를 직접 UPDATE하는 경로가 없어 잠재해 있었다.
--
-- 의도(연령 게이트 우회 방지: 생년월일은 바꿀 수 없다)는 트리거로 옮긴다. 트리거는 RLS 밖에서
-- old/new를 직접 비교하므로 재귀가 없고, 어느 역할이 와도 같은 규칙이 적용된다.
create or replace function public.tg_profiles_birthdate_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.birthdate is distinct from old.birthdate then
    raise exception 'birthdate is immutable' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  return new;
end $$;

drop trigger if exists profiles_birthdate_immutable on public.profiles;
create trigger profiles_birthdate_immutable
  before update of birthdate on public.profiles
  for each row execute function public.tg_profiles_birthdate_immutable();

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());
