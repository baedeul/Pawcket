-- Pawcket migration 0015: 콘텐츠 주체 전환 — Animal SNS 전환 P1 ③
-- Design v2.0 §3.2, PRD v2.0 §7.1·§17.1·§22.1
--
-- posts·comments·likes의 표시 주체를 pet으로 승격하고 행위자(actor_user_id)를 병기한다.
-- saves는 user 축 유지(개인 '나중에 보기'), 차단 필터는 actor_user_id 축 재사용.

-- ============================================================
-- posts: author_id → actor_user_id (감사·책임 축), pet_id → author_pet_id (표시 주체 승격)
-- 컬럼 rename은 기존 정책·인덱스가 자동 추적하지만, 의미가 바뀐 정책은 아래에서 재정의한다.
-- ============================================================
alter table public.posts rename column author_id to actor_user_id;
alter table public.posts rename column pet_id to author_pet_id;
-- FK 제약 이름도 새 컬럼명으로 — PostgREST 임베딩 힌트(!posts_author_pet_id_fkey)가 참조한다
alter table public.posts rename constraint posts_author_id_fkey to posts_actor_user_id_fkey;
alter table public.posts rename constraint posts_pet_id_fkey to posts_author_pet_id_fkey;
-- author_pet_id는 nullable 유지: 펫 삭제 시 set null 익명화("삭제된 프로필") 경로 보존.
-- 신규 게시물의 not null은 INSERT 정책이 강제한다.

drop index public.posts_author;
create index posts_author_pet on public.posts (author_pet_id, created_at desc);
create index posts_actor on public.posts (actor_user_id, created_at desc);  -- 모더레이션·차단 축

-- INSERT: 행위자 본인 + 내 펫 명의 + 펫이 active (memorial 신규 게시 차단 — PRD 9.1)
drop policy posts_insert_own on public.posts;
create policy posts_insert_own on public.posts
  for insert with check (
    actor_user_id = auth.uid()
    and status = 'published'
    and featured = false
    and author_pet_id is not null
    and public.is_guardian(author_pet_id)
    and exists (select 1 from public.pets p where p.id = author_pet_id and p.status = 'active')
  );

-- SELECT: published 공개 + 차단 양방향 필터(actor 축 — 0003 원본과 동일 구조)
drop policy posts_select on public.posts;
create policy posts_select on public.posts
  for select using (
    (status = 'published'
      and not exists (select 1 from blocks b
                      where (b.blocker_id = auth.uid() and b.blocked_id = actor_user_id)
                         or (b.blocker_id = actor_user_id and b.blocked_id = auth.uid())))
    or actor_user_id = auth.uid()
  );

drop policy posts_update_own on public.posts;
create policy posts_update_own on public.posts
  for update using (actor_user_id = auth.uid())
  with check (actor_user_id = auth.uid() and status in ('published','deleted'));

-- ============================================================
-- comments: 주체 병기 (탈퇴 시 actor set null 익명화 규약 유지 — Design §6.3)
-- ============================================================
alter table public.comments rename column author_id to actor_user_id;
alter table public.comments rename constraint comments_author_id_fkey to comments_actor_user_id_fkey;
alter table public.comments
  add column author_pet_id uuid references public.pets(id) on delete set null;

drop policy comments_select on public.comments;
create policy comments_select on public.comments
  for select using (
    (status = 'published'
      and not exists (select 1 from blocks b
                      where (b.blocker_id = auth.uid() and b.blocked_id = actor_user_id)
                         or (b.blocker_id = actor_user_id and b.blocked_id = auth.uid())))
    or actor_user_id = auth.uid()
  );

drop policy comments_insert on public.comments;
create policy comments_insert on public.comments
  for insert with check (
    actor_user_id = auth.uid()
    and author_pet_id is not null
    and public.is_guardian(author_pet_id)
  );

drop policy comments_delete_own on public.comments;
create policy comments_delete_own on public.comments
  for delete using (actor_user_id = auth.uid());

-- ============================================================
-- likes: pet 주체 + ★보호자 계정당 1회 (다두 어뷰징 차단 — PRD §30)
-- 재생성 — 카운터 트리거는 테이블과 함께 소멸하므로 재연결한다.
-- ============================================================
drop table public.likes;

create table public.likes (
  post_id       uuid not null references public.posts(id) on delete cascade,
  pet_id        uuid not null references public.pets(id) on delete cascade,
  actor_user_id uuid not null references auth.users(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (post_id, pet_id),
  unique (post_id, actor_user_id)   -- ★ 펫을 바꿔도 계정당 1회
);

alter table public.likes enable row level security;

create policy likes_select on public.likes for select using (true);
create policy likes_insert on public.likes
  for insert with check (
    actor_user_id = auth.uid() and public.is_guardian(pet_id)
  );
create policy likes_delete_own on public.likes
  for delete using (actor_user_id = auth.uid());

-- 카운터 재연결 (tg_like_count 함수는 0003 원본 그대로 — post_id 참조라 무수정 동작)
create trigger likes_count after insert or delete on public.likes
for each row execute function public.tg_like_count();

-- ============================================================
-- reports: 신고 대상에 펫 프로필 추가 (기본 T2 — 사유→티어 매핑은 불변)
-- T1 즉시 숨김 트리거는 post/comment 분기만 유지 — pet 대상은 운영 판정 경로 (Design §3.2)
-- ============================================================
alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post','comment','user','pet'));
