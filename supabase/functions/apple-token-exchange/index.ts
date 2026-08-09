// Edge Function: apple-token-exchange — Apple 로그인 1회차의 authorization code를
// refresh token으로 교환해 저장한다 (Design §4, PRD 24.3 / Apple 5.1.1(v))
//
// 왜 필요한가: Apple은 authorization code를 최초 로그인 때 한 번만 준다.
// 이때 refresh token으로 바꿔 두지 않으면 계정 삭제 시 revoke할 토큰이 영영 없다.
// 저장 대상 apple_oauth_tokens(0008)는 RLS ON + 정책 없음 = service role 전용이라
// 클라이언트가 직접 쓸 수 없어 이 함수를 거친다.
//
// ⚠️ client_secret 생성 로직이 account-delete/index.ts에도 있다.
//    Edge Function은 함수 디렉터리가 배포 단위라 공유 모듈 상대 경로가 배포 방식에 따라 달라져
//    자립형으로 유지한다. 한쪽을 고치면 반드시 다른 쪽도 함께 고칠 것.
//
// body: { authorization_code: string }
import { createClient } from 'npm:@supabase/supabase-js@2';
import { SignJWT, importPKCS8 } from 'npm:jose@5';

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

  const clientId = Deno.env.get('APPLE_CLIENT_ID');
  const teamId = Deno.env.get('APPLE_TEAM_ID');
  const keyId = Deno.env.get('APPLE_KEY_ID');
  const privateKeyPem = Deno.env.get('APPLE_PRIVATE_KEY');
  if (!clientId || !teamId || !keyId || !privateKeyPem) {
    // APPLE_* 미설정 환경(로컬·초기 스테이징)에서는 로그인 자체를 막지 않는다.
    // revoke 경로만 비활성이며, 클라이언트는 이 응답을 실패로 취급하지 않는다.
    return json({ data: { stored: false, reason: 'apple_env_missing' } }, 200);
  }

  const { authorization_code } = await req.json().catch(() => ({}));
  if (typeof authorization_code !== 'string' || authorization_code.length === 0) {
    return json({ error: { code: 'NOT_FOUND', message: 'authorization_code required' } }, 400);
  }

  let refreshToken: string;
  try {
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

    const response = await fetch('https://appleid.apple.com/auth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code: authorization_code,
        grant_type: 'authorization_code',
      }),
    });
    if (!response.ok) {
      throw new Error(`apple token exchange failed: ${response.status} ${await response.text()}`);
    }
    const body = (await response.json()) as { refresh_token?: string };
    if (!body.refresh_token) {
      throw new Error('apple token exchange returned no refresh_token');
    }
    refreshToken = body.refresh_token;
  } catch (e) {
    console.error('apple token exchange failed', e);
    return json({ error: { code: 'UNKNOWN', message: 'token exchange failed' } }, 502);
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const { error: upsertError } = await admin
    .from('apple_oauth_tokens')
    .upsert(
      { user_id: userId, refresh_token: refreshToken, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  if (upsertError) {
    return json({ error: { code: 'UNKNOWN', message: upsertError.message } }, 500);
  }

  return json({ data: { stored: true } }, 200);
});

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
