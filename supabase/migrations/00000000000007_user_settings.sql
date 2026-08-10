-- Pawcket migration 0007: user_settings 확정 구현 (Act-3)
-- 게이트 1 결정: user_settings 포함(알림 프롬프트 1회 노출 등), feed_events는 게이트 2로 이연(설계 §3.2 갱신)
create table public.user_settings (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  push_prompt_seen  boolean not null default false,
  updated_at        timestamptz not null default now()
);

alter table public.user_settings enable row level security;
create policy user_settings_own on public.user_settings
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
