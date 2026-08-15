-- Pawcket migration 0025: first_reaction_received 서버측 발행 — Act-5 (🔴#13)
--
-- Plan §4.1 DoD 관계 형성 퍼널의 3번째 단계. "내 펫 게시물이 처음으로 반응(좋아요·댓글)을
-- 받은 순간"은 받는 쪽 클라이언트가 관찰할 수 없으므로 서버(트리거)가 발행한다.
-- pg_net으로 PostHog capture에 비동기 POST — 트리거는 큐잉만 하고 본 트랜잭션을 막지 않는다.
--
-- 키는 analytics_config에 둔다 (RLS 전면 차단 — service role만).
-- 로컬·CI는 키가 없어 no-op: 테스트는 더미 키를 넣고 net.http_request_queue를 assert한다.
-- phc_ 키는 클라이언트 배포물에도 들어가는 공개 write-only 키다 — 유출 리스크 축이 아니라
-- 환경(로컬 이벤트 오염) 축의 통제가 목적이다.

create extension if not exists pg_net;

create table public.analytics_config (
  id boolean primary key default true check (id), -- 단일 행 강제
  posthog_key text,
  posthog_host text not null default 'https://us.i.posthog.com',
  environment text not null default 'unknown' -- 'preview' | 'production' — 이벤트 env 속성
);
alter table public.analytics_config enable row level security;
-- 정책 없음 = 전면 차단 (service role·definer 함수만 접근)

create or replace function public.emit_first_reaction()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_pet uuid;
  v_reactions int;
  v_guardian uuid;
  v_key text;
  v_host text;
  v_env text;
begin
  select p.author_pet_id into v_pet from posts p where p.id = new.post_id;
  if v_pet is null then return new; end if;

  -- 자기 반응(같은 펫 guardian의 좋아요·댓글)은 관계 형성이 아니다
  if new.actor_user_id is null or exists (
    select 1 from pet_guardians g
    where g.pet_id = v_pet and g.user_id = new.actor_user_id
  ) then
    return new;
  end if;

  -- AFTER INSERT: 이 행 포함 타인 반응 총계가 1이면 "첫 반응"이다
  select
    (select count(*) from likes l join posts p on p.id = l.post_id
     where p.author_pet_id = v_pet
       and not exists (select 1 from pet_guardians g
                       where g.pet_id = v_pet and g.user_id = l.actor_user_id))
    +
    (select count(*) from comments c join posts p on p.id = c.post_id
     where p.author_pet_id = v_pet and c.actor_user_id is not null
       and not exists (select 1 from pet_guardians g
                       where g.pet_id = v_pet and g.user_id = c.actor_user_id))
  into v_reactions;
  if v_reactions <> 1 then return new; end if;

  -- 수신 주체 = 게시물 펫의 owner guardian (감사 축과 동일 규약)
  select user_id into v_guardian from pet_guardians
  where pet_id = v_pet order by (role = 'owner') desc, created_at limit 1;
  if v_guardian is null then return new; end if;

  select posthog_key, posthog_host, environment into v_key, v_host, v_env from analytics_config;
  if v_key is null then return new; end if; -- 로컬·CI: 미설정 no-op

  perform net.http_post(
    url := v_host || '/capture/',
    body := jsonb_build_object(
      'api_key', v_key,
      'event', 'first_reaction_received',
      'distinct_id', v_guardian::text,
      'properties', jsonb_build_object(
        'post_id', new.post_id::text,
        'reaction', tg_table_name,
        'pet_id', v_pet::text,
        'env', v_env
      )
    ),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return new;
end;
$$;

create trigger tg_first_reaction_like
  after insert on public.likes
  for each row execute function public.emit_first_reaction();

create trigger tg_first_reaction_comment
  after insert on public.comments
  for each row execute function public.emit_first_reaction();
