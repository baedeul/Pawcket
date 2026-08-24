-- 0034: 핸들 가용성 조회를 네임스페이스별로 바로잡고, 추천 아이디까지 한 번에 준다
-- (2026-08-24 사용자 결정 — 인라인 안내 + 추천 칩 UX).
--
-- 배경: 프로필(1/3)의 가용성 힌트가 check_handle(pets·community_animals만 검사)을 쓰고
-- 있었다 — profiles는 안 보므로 이미 쓰는 아이디에 "사용할 수 있어요"가 떴고, 제출에서
-- unique 위반 원문("duplicate key…")이 사용자에게 그대로 노출됐다.
--
-- 설계:
--   · handle_status(p_handle, p_scope): {valid, available, suggestions[]} 한 번의 호출로
--     형식·가용성·추천안을 돌려준다. scope='profile'은 profiles를, scope='pet'은
--     pets+community_animals(기존 check_handle과 같은 공유 네임스페이스)를 본다.
--   · 추천안은 서버가 같은 scope로 가용성까지 확인해 최대 3개만 준다 — 클라가 후보마다
--     RPC를 다시 부르면 rate limit(30/h)이 금방 바닥난다.
--   · signup_complete는 형식을 사전 검증하고 unique 위반을 HANDLE_TAKEN 힌트로 변환한다
--     — 서버 원문이 사용자 알림으로 새는 일이 없다. (create_pet은 0013부터 이미 동일 규약)
--   · check_handle은 기존 시그니처 그대로 둔다(pgTAP 22·기존 화면 호환).

create or replace function public.handle_status(p_handle text, p_scope text default 'profile')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_handle text := lower(trim(p_handle));
  v_base   text;
  v_taken  boolean;
  v_sug    text[] := '{}';
  v_cand   text;
  v_i      int := 0;
begin
  if p_scope not in ('profile', 'pet') then
    raise exception 'invalid scope' using errcode = 'P0001', hint = 'UNKNOWN';
  end if;
  perform check_rate_limit('handle_check', 30, interval '1 hour');

  if v_handle !~ '^[a-z0-9_.]{3,30}$' then
    return jsonb_build_object('valid', false, 'available', false, 'suggestions', '[]'::jsonb);
  end if;

  if p_scope = 'profile' then
    v_taken := exists (select 1 from profiles where handle = v_handle::extensions.citext);
  else
    v_taken := exists (select 1 from pets where handle = v_handle::extensions.citext)
            or exists (select 1 from community_animals where handle = v_handle::extensions.citext);
  end if;

  if not v_taken then
    return jsonb_build_object('valid', true, 'available', true, 'suggestions', '[]'::jsonb);
  end if;

  -- 추천안: base + 접미/접두 변형 → 무작위 2자리 숫자. 각 후보를 같은 scope로 재검사해
  -- "눌렀는데 또 중복"이 나오지 않게 한다. 30자 제한을 넘는 후보는 건너뛴다.
  v_base := left(v_handle, 24);
  for v_cand in
    select c from unnest(array[
      v_base || '_daily',
      'hello_' || left(v_base, 23),
      v_base || '_' || to_char(floor(random() * 90 + 10), 'FM99'),
      v_base || to_char(floor(random() * 90 + 10), 'FM99'),
      v_base || '_paw',
      v_base || '_' || to_char(floor(random() * 900 + 100), 'FM999')
    ]) as c
  loop
    exit when array_length(v_sug, 1) >= 3;
    v_i := v_i + 1;
    if length(v_cand) > 30 or v_cand !~ '^[a-z0-9_.]{3,30}$' then
      continue;
    end if;
    if p_scope = 'profile' then
      continue when exists (select 1 from profiles where handle = v_cand::extensions.citext);
    else
      continue when exists (select 1 from pets where handle = v_cand::extensions.citext)
                 or exists (select 1 from community_animals where handle = v_cand::extensions.citext);
    end if;
    if v_cand = any (v_sug) then
      continue;
    end if;
    v_sug := v_sug || v_cand;
  end loop;

  return jsonb_build_object(
    'valid', true, 'available', false,
    'suggestions', to_jsonb(coalesce(v_sug, '{}'::text[]))
  );
end $$;

revoke execute on function public.handle_status(text, text) from public, anon;
grant execute on function public.handle_status(text, text) to authenticated, service_role;

-- signup_complete — 형식 사전 검증 + unique 위반 → HANDLE_TAKEN (본문은 0001 그대로 승계)
create or replace function public.signup_complete(
  p_birthdate date,
  p_handle    text,
  p_display_name text,
  p_timezone  text,
  p_consents  jsonb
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
  if lower(trim(p_handle)) !~ '^[a-z0-9_.]{3,30}$' then
    raise exception 'invalid handle format' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end if;
  if not (p_consents @> '[{"type":"tos","granted":true}]'
      and p_consents @> '[{"type":"privacy","granted":true}]') then
    raise exception 'required consent missing' using errcode = 'P0001', hint = 'CONSENT_REQUIRED';
  end if;

  begin
    insert into profiles (user_id, handle, display_name, birthdate, timezone)
    values (v_user, lower(trim(p_handle)), p_display_name, p_birthdate, coalesce(p_timezone, 'Asia/Seoul'))
    returning * into v_profile;
  exception when unique_violation then
    -- 원문(duplicate key value violates …)이 사용자 알림으로 새지 않게 힌트로 변환
    raise exception 'handle taken' using errcode = 'P0001', hint = 'HANDLE_TAKEN';
  end;

  for c in select * from jsonb_array_elements(p_consents) loop
    insert into consents (user_id, consent_type, granted, doc_version)
    values (v_user, c->>'type', (c->>'granted')::boolean, coalesce(c->>'doc_version','v1'))
    on conflict (user_id, consent_type) do update
      set granted = excluded.granted, doc_version = excluded.doc_version, decided_at = now();
  end loop;

  return v_profile;
end $$;

-- 하드닝 재적용 (0011 규약 — create or replace가 PUBLIC 실행권을 복원한다)
revoke execute on function public.signup_complete(date, text, text, text, jsonb) from public, anon;
grant execute on function public.signup_complete(date, text, text, text, jsonb) to authenticated, service_role;
