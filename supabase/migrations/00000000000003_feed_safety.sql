-- Pawcket migration 0003: 피드·소셜·신고 3티어·건강 일정 + 계정 삭제 대비 FK 조정
-- Design §3.2(posts/reports), §6.3(익명화), PRD 7.1·17.1

-- ============================================================
-- 계정 삭제 시 공동 기록 익명화 대비: FK를 set null로 조정 (Design §6.3)
-- ============================================================
alter table public.routine_logs alter column completed_by drop not null;
alter table public.routine_logs drop constraint routine_logs_completed_by_fkey;
alter table public.routine_logs add constraint routine_logs_completed_by_fkey
  foreign key (completed_by) references auth.users(id) on delete set null;
-- completed_by가 null이면 클라이언트는 "탈퇴한 사용자"로 표시

-- ============================================================
-- 소셜 그래프·차단
-- ============================================================
create table public.follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  followee_id uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create table public.blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- ============================================================
-- 피드 (게이트 1: 사진만 — Design §11.3)
-- ============================================================
create table public.posts (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid references auth.users(id) on delete set null, -- 탈퇴 시 익명화 선택지 (Design §6.3)
  pet_id        uuid references public.pets(id) on delete set null,
  body          text check (body is null or length(body) <= 2000),
  kind          text not null default 'photo' check (kind in ('photo','routine_proof')),
  status        text not null default 'published'
                check (status in ('published','hidden_pending','removed','deleted')),
  featured      boolean not null default false,
  like_count    int not null default 0,
  comment_count int not null default 0,
  created_at    timestamptz not null default now()
);

create index posts_feed on public.posts (status, created_at desc);
create index posts_author on public.posts (author_id, created_at desc);

create table public.post_media (
  id           uuid primary key default gen_random_uuid(),
  post_id      uuid not null references public.posts(id) on delete cascade,
  storage_path text not null,
  width        int,
  height       int,
  sort_order   int not null default 0
);

create table public.comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts(id) on delete cascade,
  author_id  uuid references auth.users(id) on delete set null,
  body       text not null check (length(body) between 1 and 1000),
  status     text not null default 'published'
             check (status in ('published','hidden_pending','removed','deleted')),
  created_at timestamptz not null default now()
);

create table public.likes (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.saves (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- 카운터 캐시 트리거
create or replace function public.tg_like_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update posts set like_count = like_count + 1 where id = new.post_id;
  elsif tg_op = 'DELETE' then
    update posts set like_count = greatest(like_count - 1, 0) where id = old.post_id;
  end if;
  return null;
end $$;
create trigger likes_count after insert or delete on public.likes
for each row execute function public.tg_like_count();

create or replace function public.tg_comment_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update posts set comment_count = comment_count + 1 where id = new.post_id;
  elsif tg_op = 'DELETE' then
    update posts set comment_count = greatest(comment_count - 1, 0) where id = old.post_id;
  end if;
  return null;
end $$;
create trigger comments_count after insert or delete on public.comments
for each row execute function public.tg_comment_count();

-- ============================================================
-- 신고 3티어 (Design §3.2, PRD 17.1)
-- 사유→티어 매핑은 apps/mobile/src/domain/report-tiers.ts와 반드시 일치
-- ============================================================
create type public.report_tier as enum ('T1','T2','T3');

create or replace function public.report_tier_for(p_reason text)
returns public.report_tier language sql immutable as $$
  select case p_reason
    when 'abuse_ongoing'      then 'T1'::public.report_tier
    when 'location_exposed'   then 'T1'::public.report_tier
    when 'poison_trap'        then 'T1'::public.report_tier
    when 'abuse_content'      then 'T2'::public.report_tier
    when 'fake_medical'       then 'T2'::public.report_tier
    when 'doxxing'            then 'T2'::public.report_tier
    when 'harassment'         then 'T2'::public.report_tier
    when 'prohibited_other'   then 'T2'::public.report_tier
    when 'spam'               then 'T3'::public.report_tier
    else                           'T3'::public.report_tier
  end
$$;

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post','comment','user')),
  target_id   uuid not null,
  reason_code text not null,
  tier        public.report_tier not null,
  status      text not null default 'open'
              check (status in ('open','in_review','actioned','rejected')),
  sla_due_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);

create index reports_queue on public.reports (status, sla_due_at);

-- 티어·SLA 자동 산정 + T1 즉시 숨김 (무인 시간대 커버 — Design §2.2)
create or replace function public.tg_reports_triage() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.tier := report_tier_for(new.reason_code);
  new.sla_due_at := now() + case new.tier
    when 'T1' then interval '1 hour'
    when 'T2' then interval '24 hours'
    else interval '72 hours' end;

  if new.tier = 'T1' then
    if new.target_type = 'post' then
      update posts set status = 'hidden_pending'
      where id = new.target_id and status = 'published';
    elsif new.target_type = 'comment' then
      update comments set status = 'hidden_pending'
      where id = new.target_id and status = 'published';
    end if;
    -- 게이트 3에서 추가: 대상 계정 위치 접근 동결 (location_access_requests)
  end if;
  return new;
end $$;

create trigger reports_triage before insert on public.reports
for each row execute function public.tg_reports_triage();

-- ============================================================
-- 건강 일정 (FR-15: 예방접종·미용·투약)
-- ============================================================
create table public.care_schedules (
  id         uuid primary key default gen_random_uuid(),
  pet_id     uuid not null references public.pets(id) on delete cascade,
  kind       text not null check (kind in ('vaccination','grooming','medication','checkup','custom')),
  title      text not null check (length(title) between 1 and 100),
  due_at     timestamptz not null,
  done_at    timestamptz,
  note       text,
  created_at timestamptz not null default now()
);

create index care_schedules_pet on public.care_schedules (pet_id, due_at);

-- ============================================================
-- RLS
-- ============================================================
alter table public.follows enable row level security;
alter table public.blocks enable row level security;
alter table public.posts enable row level security;
alter table public.post_media enable row level security;
alter table public.comments enable row level security;
alter table public.likes enable row level security;
alter table public.saves enable row level security;
alter table public.reports enable row level security;
alter table public.care_schedules enable row level security;

create policy follows_own on public.follows
  for all using (follower_id = auth.uid()) with check (follower_id = auth.uid());
create policy follows_see_followers on public.follows
  for select using (followee_id = auth.uid());

create policy blocks_own on public.blocks
  for all using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

-- posts: published는 차단 관계 제외 전체 공개, 그 외 상태는 작성자만 (운영자는 service role)
create policy posts_select on public.posts
  for select using (
    (status = 'published'
      and not exists (select 1 from blocks b
                      where (b.blocker_id = auth.uid() and b.blocked_id = author_id)
                         or (b.blocker_id = author_id and b.blocked_id = auth.uid())))
    or author_id = auth.uid()
  );
create policy posts_insert_own on public.posts
  for insert with check (author_id = auth.uid() and status = 'published' and featured = false);
create policy posts_update_own on public.posts
  for update using (author_id = auth.uid())
  with check (author_id = auth.uid() and status in ('published','deleted'));
-- status 'hidden_pending'/'removed' 전환은 트리거·운영자(service role)만

create policy post_media_select on public.post_media
  for select using (exists (select 1 from posts p where p.id = post_id));
-- media-ingest가 만든 본인 경로만 연결 가능 (EXIF 소거 보장 경로 — Design §7)
create policy post_media_insert on public.post_media
  for insert with check (
    exists (select 1 from posts p where p.id = post_id and p.author_id = auth.uid())
    and storage_path like auth.uid()::text || '/%'
  );

create policy comments_select on public.comments
  for select using (status = 'published' or author_id = auth.uid());
create policy comments_insert on public.comments
  for insert with check (author_id = auth.uid());
create policy comments_delete_own on public.comments
  for delete using (author_id = auth.uid());

create policy likes_own on public.likes
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy likes_select on public.likes for select using (true);

create policy saves_own on public.saves
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy reports_insert on public.reports
  for insert with check (reporter_id = auth.uid());
create policy reports_select_own on public.reports
  for select using (reporter_id = auth.uid());

create policy care_schedules_guardian on public.care_schedules
  for all using (public.is_guardian(pet_id)) with check (public.is_guardian(pet_id));

-- ============================================================
-- Storage 버킷: 처리된 미디어 전용 (쓰기는 media-ingest EF의 service role만)
-- ============================================================
insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do nothing;

create policy media_read on storage.objects
  for select using (bucket_id = 'media');
-- INSERT 정책 없음 → anon/authenticated 직접 업로드 차단 (Design §7)
