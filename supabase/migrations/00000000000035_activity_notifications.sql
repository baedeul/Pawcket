-- 0035: 인앱 활동 알림함 (2026-08-25 결정 — 종 아이콘을 동의 관리에서 알림함으로 전환)
--
-- 범위: like · comment · follow · invite_accepted 4종 (category check는 확장형).
-- 계정 축(recipient_user_id) — 다펫 계정의 모든 펫 알림을 한 인박스로 받는다
-- (push_tokens.user_id와 같은 축이라 향후 푸시 발송이 그대로 이어진다: pushed_at 마커).
--
-- 쓰기 경로는 definer 트리거·RPC뿐이다 — INSERT/UPDATE 정책이 없고, 0009의
-- default privileges가 authenticated에 CRUD를 자동 부여하므로 명시 revoke로 이중 차단.
-- 차단 필터는 read-time(RLS select)에 둔다: 사후 차단이 과거 알림도 소급해 숨기고,
-- 배지 카운트(select count)와 목록이 같은 정책을 타서 둘이 어긋날 수 없다.

create table public.notifications (
  id                uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  category          text not null check (category in ('like','comment','follow','invite_accepted')),
  actor_user_id     uuid references auth.users(id) on delete set null,  -- 감사·차단 축 (탈퇴 시 익명화)
  actor_pet_id      uuid references public.pets(id) on delete set null, -- 표시 주체 (삭제되면 '삭제된 프로필')
  target_pet_id     uuid references public.pets(id) on delete set null, -- 내 어느 펫에 대한 알림인지
  post_id           uuid references public.posts(id) on delete cascade,
  comment_id        uuid references public.comments(id) on delete cascade,
  body_preview      text,          -- comment: left(body, 80)
  created_at        timestamptz not null default now(),
  read_at           timestamptz,
  pushed_at         timestamptz    -- 향후 push-dispatch 소비 마커 (지금은 항상 null)
);

create index notifications_recipient on public.notifications (recipient_user_id, created_at desc);
create index notifications_unread on public.notifications (recipient_user_id) where read_at is null;
create index notifications_unpushed on public.notifications (created_at) where pushed_at is null;
-- 좋아요·팔로우 dedupe: 언좋아요→재좋아요, 언팔→재팔이 재알림을 만들지 않는다(토글 스팸 방지).
-- 행은 언좋아요 때도 지우지 않는다 — 지우면 재좋아요가 다시 알리는 스팸 벡터가 열린다.
create unique index notifications_dedupe on public.notifications
  (recipient_user_id, category, actor_pet_id,
   coalesce(post_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where category in ('like','follow');

alter table public.notifications enable row level security;

-- 읽기: 내 알림만 + 차단 양방향 필터 (0015 posts_select와 동일 구조)
create policy notifications_select_own on public.notifications
  for select using (
    recipient_user_id = auth.uid()
    and not exists (select 1 from blocks b
                    where (b.blocker_id = auth.uid() and b.blocked_id = actor_user_id)
                       or (b.blocker_id = actor_user_id and b.blocked_id = auth.uid()))
  );

revoke insert, update, delete on public.notifications from authenticated;
revoke all on public.notifications from anon;

-- ============================================================
-- fan-out 헬퍼 — 대상 펫의 보호자 전원에게 (무료 티어 N≤2, '가족' 모델).
-- 0025의 owner-first 단일 수신과 다른 선택이다: 그쪽은 계측 이벤트(distinct_id 1개),
-- 여기는 사용자별 UX다. 자기반응 억제는 호출부에서 이미 걸러진 뒤다.
-- ============================================================
create or replace function public._notify_pet_guardians(
  p_pet uuid, p_category text, p_actor_user uuid, p_actor_pet uuid,
  p_post uuid, p_comment uuid, p_preview text
) returns void
language sql security definer set search_path = public as $$
  insert into notifications
    (recipient_user_id, category, actor_user_id, actor_pet_id,
     target_pet_id, post_id, comment_id, body_preview)
  select g.user_id, p_category, p_actor_user, p_actor_pet, p_pet, p_post, p_comment, p_preview
  from pet_guardians g
  where g.pet_id = p_pet
  on conflict do nothing;  -- 부분 unique(notifications_dedupe)도 여기서 잡힌다
$$;
revoke execute on function public._notify_pet_guardians(uuid, text, uuid, uuid, uuid, uuid, text)
  from public, anon, authenticated;

-- 좋아요 → 게시물 주인 펫의 보호자들. 길동물 게시물(author_pet_id null)은 v1 제외.
create or replace function public.tg_notify_like()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_pet uuid;
begin
  select p.author_pet_id into v_pet from posts p where p.id = new.post_id;
  if v_pet is null then return null; end if;
  -- 자기 반응(같은 펫 guardian) 억제 — 0025와 동일 술어
  if new.actor_user_id is null or exists (
    select 1 from pet_guardians g
    where g.pet_id = v_pet and g.user_id = new.actor_user_id
  ) then
    return null;
  end if;
  perform _notify_pet_guardians(v_pet, 'like', new.actor_user_id, new.pet_id,
                                new.post_id, null, null);
  return null;
end $$;
revoke execute on function public.tg_notify_like() from public, anon, authenticated;

-- 댓글 → 동일 + 미리보기 80자. soft-delete(status='deleted')는 알림을 회수하지 않는다(v1) —
-- 탭스루한 스레드에서 삭제된 댓글로 보이는 것으로 충분하다.
create or replace function public.tg_notify_comment()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_pet uuid;
begin
  select p.author_pet_id into v_pet from posts p where p.id = new.post_id;
  if v_pet is null then return null; end if;
  if new.actor_user_id is null or exists (
    select 1 from pet_guardians g
    where g.pet_id = v_pet and g.user_id = new.actor_user_id
  ) then
    return null;
  end if;
  perform _notify_pet_guardians(v_pet, 'comment', new.actor_user_id, new.author_pet_id,
                                new.post_id, new.id, left(new.body, 80));
  return null;
end $$;
revoke execute on function public.tg_notify_comment() from public, anon, authenticated;

-- 팔로우 → followee 펫의 보호자들. claim_pet_invite의 맞팔 2행은 수신자가 서로 달라
-- 각각 정당한 알림이다("맞팔") — 특수 처리 없음.
create or replace function public.tg_notify_follow()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.actor_user_id is null or exists (
    select 1 from pet_guardians g
    where g.pet_id = new.followee_pet_id and g.user_id = new.actor_user_id
  ) then
    return null;
  end if;
  perform _notify_pet_guardians(new.followee_pet_id, 'follow', new.actor_user_id,
                                new.follower_pet_id, null, null, null);
  return null;
end $$;
revoke execute on function public.tg_notify_follow() from public, anon, authenticated;

-- 부착은 이 마이그레이션 안에서 — 0015가 likes를 drop/재생성한 전례(트리거는 테이블과 함께
-- 사라진다)가 있어, 과거 마이그레이션의 부착에 기대지 않는다. tg_first_reaction_*와는
-- 독립적인 AFTER INSERT 행 트리거다(알파벳 순 발화, 상호작용 없음).
create trigger tg_notify_like_ins    after insert on public.likes    for each row execute function public.tg_notify_like();
create trigger tg_notify_comment_ins after insert on public.comments for each row execute function public.tg_notify_comment();
create trigger tg_notify_follow_ins  after insert on public.follows  for each row execute function public.tg_notify_follow();

-- ============================================================
-- accept_invite 재정의 — 본문은 0001:190-212 verbatim + 알림 insert 한 줄.
-- ⚠️ 이 정의가 이제 정본이다. 0001과의 행동 diff는 알림 insert 외에 0이어야 한다.
-- 수신자 = 초대자만(수락자 본인이 곧 새 보호자라 fan-out 불필요), actor_pet은 null
-- (행위자가 사람) — UI는 target 펫 정체성으로 렌더한다.
-- ============================================================
create or replace function public.accept_invite(p_code text)
returns public.pet_guardians
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_invite public.guardian_invites;
  v_guardian public.pet_guardians;
begin
  select * into v_invite from guardian_invites
  where code = p_code and used_at is null and expires_at > now()
  for update;
  if not found then
    raise exception 'invalid or expired invite' using errcode = 'P0001', hint = 'NOT_FOUND';
  end if;
  if (select count(*) from pet_guardians where pet_id = v_invite.pet_id and role <> 'owner') >= 1 then
    raise exception 'guardian limit reached' using errcode = 'P0001', hint = 'GUARDIAN_LIMIT';
  end if;
  insert into pet_guardians (pet_id, user_id, role)
  values (v_invite.pet_id, v_user, v_invite.role)
  returning * into v_guardian;
  update guardian_invites set used_by = v_user, used_at = now() where id = v_invite.id;
  insert into notifications (recipient_user_id, category, actor_user_id, target_pet_id)
  values (v_invite.inviter_id, 'invite_accepted', v_user, v_invite.pet_id);
  return v_guardian;
end $$;
-- 하드닝 재적용 (0011 규약)
revoke execute on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated, service_role;

-- 읽음 처리 — 직접 UPDATE 정책 대신 RPC (repo의 "쓰기는 RPC만" 관례).
-- p_before = 클라가 본 최신 행의 created_at — 세션 중 도착한 안 본 알림을 실수로 읽음 처리하지 않는다.
create or replace function public.mark_notifications_read(p_before timestamptz default now())
returns void
language sql security definer set search_path = public as $$
  update notifications set read_at = now()
  where recipient_user_id = auth.uid() and read_at is null and created_at <= p_before;
$$;
revoke execute on function public.mark_notifications_read(timestamptz) from public, anon;
grant execute on function public.mark_notifications_read(timestamptz) to authenticated, service_role;
