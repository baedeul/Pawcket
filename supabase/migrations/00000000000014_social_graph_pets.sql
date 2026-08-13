-- Pawcket migration 0014: follows pet↔pet 전환 — Animal SNS 전환 P1 ②
-- Design v2.0 §3.2, PRD v2.0 §7.5·§22.1
--
-- 팔로우의 표시 주체는 pet, 행위자·법적 책임은 actor_user_id(사람)로 병기한다.
-- blocks는 user↔user 유지 (다두 우회 방지 + RLS 서브쿼리 재사용 — Design v2.0 확정).

-- ============================================================
-- follows 재생성 (파괴 허용 — 실사용자 0)
-- ============================================================
drop table public.follows;

create table public.follows (
  follower_pet_id uuid not null references public.pets(id) on delete cascade,
  followee_pet_id uuid not null references public.pets(id) on delete cascade,
  actor_user_id   uuid not null references auth.users(id) on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (follower_pet_id, followee_pet_id),
  check (follower_pet_id <> followee_pet_id)
);

-- 팔로워 목록 조회용 역방향 인덱스 (PK가 follower 방향을 커버)
create index follows_followee on public.follows (followee_pet_id, created_at desc);

alter table public.follows enable row level security;

-- SELECT 공개: 팔로워 수·관계는 공개 정보 (차단 필터는 콘텐츠 조회에서 적용 — posts RLS)
create policy follows_select_public on public.follows
  for select using (true);

-- INSERT: 내 활성 펫(guardian) 명의 + 행위자 = 본인
create policy follows_insert on public.follows
  for insert with check (
    actor_user_id = auth.uid()
    and public.is_guardian(follower_pet_id)
  );

-- DELETE(언팔로우): follower 펫의 guardian이면 가능 (공동 보호자 포함)
create policy follows_delete on public.follows
  for delete using (public.is_guardian(follower_pet_id));

-- ============================================================
-- 팔로워 카운터 캐시 (0003 likes 카운터 패턴)
-- ============================================================
create or replace function public.tg_follow_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update pets set follower_count  = follower_count + 1  where id = new.followee_pet_id;
    update pets set following_count = following_count + 1 where id = new.follower_pet_id;
  elsif tg_op = 'DELETE' then
    update pets set follower_count  = greatest(follower_count - 1, 0)  where id = old.followee_pet_id;
    update pets set following_count = greatest(following_count - 1, 0) where id = old.follower_pet_id;
  end if;
  return null;
end $$;
revoke execute on function public.tg_follow_count() from public, anon, authenticated;

create trigger follows_count after insert or delete on public.follows
for each row execute function public.tg_follow_count();
