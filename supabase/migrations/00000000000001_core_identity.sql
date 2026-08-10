-- Pawcket migration 0001: 계정·프로필·동의·반려동물·수명주기
-- Design §3 (docs/02-design/features/pawcket.design.md)

create extension if not exists citext;

-- ============================================================
-- 프로필 + 연령 게이트 (Design §3.2, PRD 5.3)
-- ============================================================
create table public.profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  handle       citext unique not null check (length(handle) between 3 and 30),
  display_name text not null check (length(display_name) between 1 and 40),
  birthdate    date not null,
  timezone     text not null default 'Asia/Seoul',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create or replace function public.is_minor(p_birthdate date)
returns boolean language sql stable as
$$ select p_birthdate > (current_date - interval '18 years') $$;

create or replace function public.age_years(p_birthdate date)
returns int language sql stable as
$$ select date_part('year', age(current_date, p_birthdate))::int $$;

-- ============================================================
-- 동의 (Design §3.2, PRD 8.3) — 유형별 분리, 이력 append
-- ============================================================
create table public.consents (
  user_id      uuid not null references auth.users(id) on delete cascade,
  consent_type text not null check (consent_type in
    ('tos','privacy','location','location_third_party','media_ai_analysis','marketing')),
  granted      boolean not null,
  doc_version  text not null,
  decided_at   timestamptz not null default now(),
  primary key (user_id, consent_type)
);

create table public.consents_history (
  id           bigint generated always as identity primary key,
  user_id      uuid not null,
  consent_type text not null,
  granted      boolean not null,
  doc_version  text not null,
  decided_at   timestamptz not null default now()
);

create or replace function public.tg_consents_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into consents_history (user_id, consent_type, granted, doc_version, decided_at)
  values (new.user_id, new.consent_type, new.granted, new.doc_version, new.decided_at);
  return new;
end $$;

create trigger consents_history_append
after insert or update on public.consents
for each row execute function public.tg_consents_history();

-- ============================================================
-- 반려동물 + 수명주기 상태 머신 (Design §3.2·§3.3, PRD 9.1)
-- ============================================================
create type public.pet_status as enum ('active', 'memorial', 'transferred');

create table public.pets (
  id                uuid primary key default gen_random_uuid(),
  status            public.pet_status not null default 'active',
  status_changed_at timestamptz,
  name              text not null check (length(name) between 1 and 40),
  species           text not null check (species in ('dog','cat')),
  birthdate         date,
  weight_kg         numeric(5,2) check (weight_kg is null or weight_kg > 0),
  neutered          boolean,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.pet_guardians (
  pet_id     uuid not null references public.pets(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null check (role in ('owner','family','sitter')),
  created_at timestamptz not null default now(),
  primary key (pet_id, user_id)
);

create table public.guardian_invites (
  id         uuid primary key default gen_random_uuid(),
  pet_id     uuid not null references public.pets(id) on delete cascade,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  code       text unique not null default encode(gen_random_bytes(9), 'base64'),
  role       text not null default 'family' check (role in ('family','sitter')),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by    uuid references auth.users(id),
  used_at    timestamptz,
  created_at timestamptz not null default now()
);

-- 수명주기 상태 머신 가드: 허용 전이 외 UPDATE 거부 (Design §3.3)
create or replace function public.tg_pets_status_guard()
returns trigger language plpgsql as $$
begin
  if old.status = new.status then
    return new;
  end if;
  if old.status = 'active' and new.status in ('memorial','transferred') then
    new.status_changed_at := now();
    return new;
  end if;
  -- memorial → active: 7일 내 취소만 허용
  if old.status = 'memorial' and new.status = 'active'
     and old.status_changed_at > now() - interval '7 days' then
    new.status_changed_at := now();
    return new;
  end if;
  raise exception 'invalid pet status transition: % -> %', old.status, new.status
    using errcode = 'P0001', hint = 'INVALID_TRANSITION';
end $$;

create trigger pets_status_guard
before update of status on public.pets
for each row execute function public.tg_pets_status_guard();

-- ============================================================
-- 가입 완료 RPC — 연령 게이트의 서버측 강제 지점 (Design §4, PRD 5.3)
-- ============================================================
create or replace function public.signup_complete(
  p_birthdate date,
  p_handle    text,
  p_display_name text,
  p_timezone  text,
  p_consents  jsonb  -- [{"type":"tos","granted":true,"doc_version":"v1"}, ...]
) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles;
  c jsonb;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001', hint = 'AUTH_REVERIFY';
  end if;
  if p_birthdate is null or age_years(p_birthdate) < 14 then
    raise exception 'age restricted' using errcode = 'P0001', hint = 'AGE_RESTRICTED';
  end if;
  -- 필수 동의 검증
  if not (p_consents @> '[{"type":"tos","granted":true}]'
      and p_consents @> '[{"type":"privacy","granted":true}]') then
    raise exception 'required consent missing' using errcode = 'P0001', hint = 'CONSENT_REQUIRED';
  end if;

  insert into profiles (user_id, handle, display_name, birthdate, timezone)
  values (v_user, p_handle, p_display_name, p_birthdate, coalesce(p_timezone, 'Asia/Seoul'))
  returning * into v_profile;

  for c in select * from jsonb_array_elements(p_consents) loop
    insert into consents (user_id, consent_type, granted, doc_version)
    values (v_user, c->>'type', (c->>'granted')::boolean, coalesce(c->>'doc_version','v1'))
    on conflict (user_id, consent_type) do update
      set granted = excluded.granted, doc_version = excluded.doc_version, decided_at = now();
  end loop;

  return v_profile;
end $$;

-- ============================================================
-- 가족 초대 RPC — 무료 티어 1인 제한 (Design §4, PRD 19.1)
-- ============================================================
create or replace function public.invite_guardian(p_pet_id uuid, p_role text default 'family')
returns public.guardian_invites
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_invite public.guardian_invites;
begin
  if not exists (select 1 from pet_guardians
                 where pet_id = p_pet_id and user_id = v_user and role = 'owner') then
    raise exception 'only owner can invite' using errcode = 'P0001', hint = 'FORBIDDEN';
  end if;
  -- 무료 티어: owner 외 guardian 1인 제한 (게이트 4 전까지 전역 적용)
  if (select count(*) from pet_guardians where pet_id = p_pet_id and role <> 'owner') >= 1 then
    raise exception 'guardian limit reached' using errcode = 'P0001', hint = 'GUARDIAN_LIMIT';
  end if;
  insert into guardian_invites (pet_id, inviter_id, role)
  values (p_pet_id, v_user, p_role)
  returning * into v_invite;
  return v_invite;
end $$;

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
  return v_guardian;
end $$;

-- ============================================================
-- RLS (Design §3.4) — guardian 헬퍼 + 정책
-- ============================================================
create or replace function public.is_guardian(p_pet_id uuid)
returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from pet_guardians where pet_id = p_pet_id and user_id = auth.uid()) $$;

alter table public.profiles enable row level security;
alter table public.consents enable row level security;
alter table public.consents_history enable row level security;
alter table public.pets enable row level security;
alter table public.pet_guardians enable row level security;
alter table public.guardian_invites enable row level security;

-- profiles: 본인 전체 접근. birthdate 직접 UPDATE 차단(연령 게이트 우회 방지)
create policy profiles_select_own on public.profiles
  for select using (user_id = auth.uid());
create policy profiles_update_own on public.profiles
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid()
              and birthdate = (select birthdate from public.profiles p2 where p2.user_id = auth.uid()));
-- INSERT는 signup_complete RPC(security definer)만 — 정책 없음

-- consents: 본인
create policy consents_own on public.consents
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
-- consents_history: 본인 읽기만 (쓰기는 트리거)
create policy consents_history_select_own on public.consents_history
  for select using (user_id = auth.uid());

-- pets: guardian만
create policy pets_select_guardian on public.pets
  for select using (public.is_guardian(id));
create policy pets_insert_auth on public.pets
  for insert with check (auth.uid() is not null);
create policy pets_update_guardian on public.pets
  for update using (public.is_guardian(id));
create policy pets_delete_owner on public.pets
  for delete using (exists (select 1 from public.pet_guardians
                            where pet_id = id and user_id = auth.uid() and role = 'owner'));

-- pet_guardians: 해당 pet의 guardian이 목록 조회. 조작은 RPC·트리거만
create policy guardians_select on public.pet_guardians
  for select using (public.is_guardian(pet_id));
-- pets INSERT 직후 본인을 owner로 등록하는 것만 직접 허용
create policy guardians_insert_self_owner on public.pet_guardians
  for insert with check (user_id = auth.uid() and role = 'owner');
create policy guardians_delete_self on public.pet_guardians
  for delete using (user_id = auth.uid());

-- guardian_invites: 관련자만
create policy invites_select on public.guardian_invites
  for select using (inviter_id = auth.uid() or used_by = auth.uid());
