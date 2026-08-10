-- Pawcket migration 0006: 포인트 잔액 RPC (Act-2 — 최근 50건 합산 오표시 수정)
create or replace function public.point_balance()
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0)::int
  from point_transactions
  where user_id = auth.uid()
$$;
