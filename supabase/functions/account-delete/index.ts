// Edge Function: account-delete — 앱 내 계정 삭제 (Design §4·§6.3, PRD 24.3 / Apple 5.1.1(v))
// 처리 순서: JWT 검증 → 재인증 확인 → (Apple) 토큰 revoke → 단독 보호 pets 삭제 → 보존 경로 계산 →
//           미디어 전량 삭제(보존 제외, 실패 시 중단) → 게시물 삭제/익명화 → auth user 삭제
// body: { keep_posts?: boolean }  — true면 게시물을 익명 보존, false(기본)면 삭제
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { SignJWT, importPKCS8 } from 'npm:jose@5';
import { chunk, listAllEntries, selectDeletable } from './media.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return json({ error: { code: 'METHOD_NOT_ALLOWED' } }, 405);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: userData, error: authError } = await userClient.auth.getUser();
  if (authError || !userData.user) {
    return json({ error: { code: 'AUTH_REVERIFY' } }, 401);
  }
  const userId = userData.user.id;

  // 재인증 확인 (Design §6.1 AUTH_REVERIFY): 최근 10분 내 로그인만 삭제 허용
  const lastSignIn = userData.user.last_sign_in_at
    ? Date.parse(userData.user.last_sign_in_at)
    : 0;
  if (Date.now() - lastSignIn > 10 * 60 * 1000) {
    return json({ error: { code: 'AUTH_REVERIFY', message: 'recent sign-in required' } }, 401);
  }

  const { keep_posts = false } = await req.json().catch(() => ({}));

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  // 1) Sign in with Apple 토큰 revoke (PRD 24.3)
  //    APPLE_* env 미설정 환경(로컬/스테이징)에서는 건너뛴다.
  const appleIdentity = userData.user.identities?.find((i) => i.provider === 'apple');
  if (appleIdentity && Deno.env.get('APPLE_CLIENT_ID')) {
    try {
      await revokeAppleToken(userId, admin);
    } catch (e) {
      console.error('apple revoke failed', e); // revoke 실패가 삭제를 막지는 않되 로그로 감사
    }
  }

  // 2) 단독 guardian인 pets 삭제 (고아 프로필 방지 — Design §6.3)
  const { error: petsError } = await admin.rpc('delete_sole_guardian_pets', { p_user_id: userId });
  if (petsError) return json({ error: { code: 'UNKNOWN', message: petsError.message } }, 500);

  // 3) 보존할 미디어 경로 (#8) — keep_posts면 보존 게시물의 사진·영상·커버, 그리고 2)에서
  //    살아남은 공동 펫의 아바타(이 사용자가 올린 것)는 지우지 않는다.
  const keep = new Set<string>();
  if (keep_posts) {
    const { data: posts, error: postsErr } = await admin
      .from('posts').select('id').eq('actor_user_id', userId);
    if (postsErr) return json({ error: { code: 'UNKNOWN', message: postsErr.message } }, 500);
    const ids = (posts ?? []).map((p) => p.id);
    if (ids.length > 0) {
      const { data: media, error: mediaErr } = await admin
        .from('post_media').select('storage_path, poster_path').in('post_id', ids);
      if (mediaErr) return json({ error: { code: 'UNKNOWN', message: mediaErr.message } }, 500);
      for (const m of media ?? []) {
        if (m.storage_path) keep.add(m.storage_path);
        if (m.poster_path) keep.add(m.poster_path);
      }
    }
  }
  const { data: pets, error: petsAvatarErr } = await admin
    .from('pets').select('avatar_path').like('avatar_path', `${userId}/%`);
  if (petsAvatarErr) return json({ error: { code: 'UNKNOWN', message: petsAvatarErr.message } }, 500);
  for (const p of pets ?? []) if (p.avatar_path) keep.add(p.avatar_path);

  // 4) 사용자 미디어 파일 삭제 (#7) — 전량 페이지 순회, 실패는 auth 삭제 전에 멈춘다
  try {
    const names = await listAllEntries((offset, limit) =>
      admin.storage.from('media').list(userId, { limit, offset }),
    );
    const paths = selectDeletable(userId, names, keep);
    for (const batch of chunk(paths, 100)) {
      const { error: rmErr } = await admin.storage.from('media').remove(batch);
      if (rmErr) throw new Error(`storage remove failed: ${rmErr.message}`);
    }
    console.log(`account-delete media: removed ${paths.length}, kept ${keep.size}`, userId);
  } catch (e) {
    console.error('account-delete media cleanup failed — aborting before auth delete', e);
    return json({ error: { code: 'UNKNOWN', message: (e as Error).message } }, 500);
  }

  // 4.5) 게시물 처리: 기본 삭제, keep_posts면 author 익명화(FK set null이 담당하므로 no-op)
  if (!keep_posts) {
    const { error } = await admin.from('posts').delete().eq('actor_user_id', userId);
    if (error) return json({ error: { code: 'UNKNOWN', message: error.message } }, 500);
  }

  // 5) auth user 삭제 — profiles/consents 등은 FK cascade,
  //    공동 pets의 routine_logs.completed_by는 FK set null로 익명화(0003)
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    return json({ error: { code: 'UNKNOWN', message: deleteError.message } }, 500);
  }

  return json({ data: { deleted: true } }, 200);
});

/**
 * Apple token revoke — https://developer.apple.com/documentation/sign_in_with_apple/revoke_tokens
 * 필요 env: APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (PKCS8 PEM)
 * refresh token은 apple_oauth_tokens(0008)에서 조회 — apple-token-exchange EF가 로그인 1회차에 저장한다.
 * 저장된 토큰이 없으면(이메일 가입 등) 조용히 건너뛴다.
 *
 * ⚠️ client_secret 생성 로직이 apple-token-exchange/index.ts에도 있다.
 *    Edge Function은 함수 디렉터리가 배포 단위라 공유 모듈 상대 경로가 배포 방식(CLI/관리 API)에 따라
 *    달라져 자립형으로 유지한다. 한쪽을 고치면 반드시 다른 쪽도 함께 고칠 것.
 */
async function revokeAppleToken(userId: string, admin: SupabaseClient): Promise<void> {
  const clientId = Deno.env.get('APPLE_CLIENT_ID')!;
  const teamId = Deno.env.get('APPLE_TEAM_ID');
  const keyId = Deno.env.get('APPLE_KEY_ID');
  const privateKeyPem = Deno.env.get('APPLE_PRIVATE_KEY');
  if (!teamId || !keyId || !privateKeyPem) {
    throw new Error('APPLE_* env incomplete');
  }

  const { data: row } = await admin
    .from('apple_oauth_tokens')
    .select('refresh_token')
    .eq('user_id', userId)
    .maybeSingle();
  if (!row) {
    console.log('no stored apple refresh token — skip revoke', userId);
    return;
  }

  // client_secret: ES256 서명 JWT (Apple 규격 — 최대 6개월 유효, 여기서는 5분)
  const privateKey = await importPKCS8(privateKeyPem.replace(/\\n/g, '\n'), 'ES256');
  const clientSecret = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: keyId })
    .setIssuer(teamId)
    .setSubject(clientId)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey);

  const response = await fetch('https://appleid.apple.com/auth/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      token: row.refresh_token,
      token_type_hint: 'refresh_token',
    }),
  });
  if (!response.ok) {
    throw new Error(`apple revoke failed: ${response.status} ${await response.text()}`);
  }
  await admin.from('apple_oauth_tokens').delete().eq('user_id', userId);
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
