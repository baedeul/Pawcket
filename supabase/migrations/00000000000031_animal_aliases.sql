-- 0031 — 길동물 개인 별명 + 공동 피드 내용 잠금 (pawcket-care V1.1 P1)
--
-- 제품 결정(2026-08-19): 발견자는 프로필에서 자기가 돌보는 길동물을 내 펫처럼 관리한다.
-- 단, 발견자가 여럿이므로 ①이름은 각자 자기만의 별명으로(공용 이름은 Wiki 승인제 유지),
-- ②공동 피드의 게시물 내용은 작성자 본인도 수정 불가로 잠근다(삭제=soft delete는 유지).

-- ============================================================
-- 1. animal_aliases — 별명은 나만 본다
-- ============================================================
-- animal_contributors에 컬럼을 얹지 않는 이유: contributors의 select 정책이
-- "서클 안 공개"(user_id = auth.uid() or is_caretaker)라 별명이 같은 서클에 새어
-- 나간다. 별명은 개인 데이터다 — "쟤는 왜 딴 이름으로 불러?"라는 마찰과 Wiki 공용
-- 이름과의 혼선을 만들 이유가 없다. 행 격리가 되는 별도 테이블이 맞다.
create table public.animal_aliases (
  user_id    uuid not null references auth.users(id) on delete cascade,
  animal_id  uuid not null references public.community_animals(id) on delete cascade,
  alias      text not null check (char_length(alias) between 1 and 30),
  updated_at timestamptz not null default now(),
  primary key (user_id, animal_id)
);

alter table public.animal_aliases enable row level security;

-- 읽기·수정·삭제는 내 행만. 쓰기는 내가 기록한 적 있는 아이(caretaker)에게만 —
-- 지나가다 본 적도 없는 아이에게 별명부터 붙이는 것은 이 기능의 의미(돌봄 관계)가 아니다.
-- using에는 is_caretaker를 걸지 않는다: 자격을 잃어도 내 별명 행은 내 것이고,
-- 지우는 것까지 막을 이유가 없다.
create policy animal_aliases_own on public.animal_aliases
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_caretaker(animal_id));

grant select, insert, update, delete on public.animal_aliases to authenticated;
revoke all on public.animal_aliases from anon;

-- ============================================================
-- 2. 공동 피드 내용 잠금 — 여러 발견자의 기록은 바꿔치기할 수 없다
-- ============================================================
-- RLS로 막을 수 없다: 삭제가 DELETE가 아니라 UPDATE status→'deleted'(soft delete,
-- 0015 with check)라서 UPDATE를 통째로 닫으면 삭제까지 죽는다. 그리고 RLS UPDATE
-- 정책은 컬럼을 구분하지 못한다(0026의 subject 가드가 트리거인 것과 같은 이유).
-- 그래서 내용 필드(body·kind·challenge_id·featured)만 트리거로 잠근다 —
-- status 전이(삭제·복구)와 운영(service_role) 경로는 그대로다.
create or replace function public.tg_animal_posts_immutable()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.subject_type = 'community_animal'
     and (new.body is distinct from old.body
          or new.kind is distinct from old.kind
          or new.challenge_id is distinct from old.challenge_id
          or new.featured is distinct from old.featured)
     and current_setting('request.jwt.claims', true)::jsonb->>'role' is distinct from 'service_role'
     and auth.uid() is not null then
    raise exception 'community animal posts are immutable'
      using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  return new;
end $$;

revoke execute on function public.tg_animal_posts_immutable() from public, anon, authenticated;

drop trigger if exists posts_animal_feed_lock on public.posts;
create trigger posts_animal_feed_lock
  before update on public.posts
  for each row execute function public.tg_animal_posts_immutable();

comment on table public.animal_aliases is
  '길동물 개인 별명 — 나에게만 보인다. 공용 이름은 community_animals.name(Wiki 승인제).';
