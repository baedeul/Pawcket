-- Pawcket migration 0024: 친구 초대 게임화 — Act-4 (FR-28, Plan §25.5·§30)
--
-- "초코에게 친구가 필요해요" — 초대 링크로 가입한 펫과 초대한 펫을 자동 상호 팔로우로
-- 연결한다. 친구(맞팔) N마리 배지는 기존 claim_badges(0016)가 판정하므로 여기서는
-- 관계 생성까지만 책임진다.
--
-- 링크 형태: https://pawcketapp.com/@{handle}?invite={code} — /@* universal link 경로를
-- 재사용한다 (og-card가 프로필 OG를 렌더, 앱이 열리면 쿼리의 code를 클레임).

create table public.pet_invites (
  code text primary key default encode(extensions.gen_random_bytes(6), 'hex'),
  inviter_pet_id uuid not null references public.pets(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  claimed_count int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.pet_invites enable row level security;

-- 조회는 생성자 본인만 (클레임은 definer RPC가 코드로 직접 조회 — 목록 노출 불필요)
create policy pet_invites_select_own on public.pet_invites
  for select using (created_by = auth.uid());

-- 생성: 활성 펫의 guardian 본인. 펫당 코드 1개를 재사용한다 (멱등).
create or replace function public.create_pet_invite(p_pet_id uuid)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_code text;
begin
  if not is_guardian(p_pet_id) then
    raise exception 'not a guardian' using hint = 'FORBIDDEN';
  end if;

  select code into v_code
  from pet_invites
  where inviter_pet_id = p_pet_id and created_by = auth.uid()
  limit 1;
  if v_code is not null then
    return v_code;
  end if;

  insert into pet_invites (inviter_pet_id, created_by)
  values (p_pet_id, auth.uid())
  returning code into v_code;
  return v_code;
end;
$$;

-- 클레임: 초대 링크로 들어온 쪽이 자기 펫 명의로 호출 → 상호 팔로우.
-- 초대한 쪽 팔로우 행의 actor는 초대 생성자(created_by) — 감사 축 유지 (Design v2.0 §3).
create or replace function public.claim_pet_invite(p_code text, p_pet_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_invite pet_invites%rowtype;
begin
  if not is_guardian(p_pet_id) then
    raise exception 'not a guardian' using hint = 'FORBIDDEN';
  end if;

  select * into v_invite from pet_invites where code = p_code;
  if not found then
    raise exception 'invite not found' using hint = 'INVITE_INVALID';
  end if;
  if v_invite.inviter_pet_id = p_pet_id then
    raise exception 'cannot claim own invite' using hint = 'INVITE_SELF';
  end if;
  -- 같은 보호자의 다른 펫끼리 맞팔로 배지를 파밍하는 경로 차단
  if v_invite.created_by = auth.uid() then
    raise exception 'cannot claim own invite' using hint = 'INVITE_SELF';
  end if;

  -- 상호 팔로우 (멱등 — PK 충돌 무시). 카운터는 0014 트리거가 갱신한다.
  insert into follows (follower_pet_id, followee_pet_id, actor_user_id)
  values (p_pet_id, v_invite.inviter_pet_id, auth.uid())
  on conflict do nothing;
  insert into follows (follower_pet_id, followee_pet_id, actor_user_id)
  values (v_invite.inviter_pet_id, p_pet_id, v_invite.created_by)
  on conflict do nothing;

  update pet_invites set claimed_count = claimed_count + 1 where code = p_code;
end;
$$;

-- 하드닝 (0011 규약)
revoke execute on function public.create_pet_invite(uuid) from public, anon;
revoke execute on function public.claim_pet_invite(text, uuid) from public, anon;
grant execute on function public.create_pet_invite(uuid) to authenticated, service_role;
grant execute on function public.claim_pet_invite(text, uuid) to authenticated, service_role;
