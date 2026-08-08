// Edge Function: media-ingest — 사진 업로드의 유일한 경로 (Design §2.2·§7, PRD 12.2)
// 역할: JWT 검증 → 이미지 디코드·재인코딩(EXIF/GPS/기기 메타데이터 전량 소거) → Storage 저장
// 클라이언트 직접 업로드는 버킷 정책으로 차단되어 있으므로, 이 함수를 거친 파일만 존재한다.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { Image } from 'https://deno.land/x/imagescript@1.3.0/mod.ts';

const MAX_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_DIMENSION = 2048;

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

  // Rate limit: 20건/시간 (migration 0010 — service role 호출이므로 p_user_id 전달)
  const rateLimiter = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const { error: rateError } = await rateLimiter.rpc('check_rate_limit', {
    p_action: 'media_ingest',
    p_limit: 20,
    p_window: '1 hour',
    p_user_id: userId,
  });
  if (rateError) {
    return json({ error: { code: 'RATE_LIMITED', message: 'too many uploads' } }, 429);
  }

  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) {
    return json({ error: { code: 'MEDIA_REJECTED', message: 'invalid size' } }, 400);
  }

  // 디코드 → 재인코딩: 원본 컨테이너의 EXIF/GPS/메이커노트가 결과물에 존재할 수 없다.
  let image: Image;
  try {
    const decoded = await Image.decode(buf);
    if (decoded instanceof Image) {
      image = decoded;
    } else {
      return json({ error: { code: 'MEDIA_REJECTED', message: 'unsupported format' } }, 400);
    }
  } catch {
    return json({ error: { code: 'MEDIA_REJECTED', message: 'decode failed' } }, 400);
  }

  if (image.width > MAX_DIMENSION || image.height > MAX_DIMENSION) {
    const scale = MAX_DIMENSION / Math.max(image.width, image.height);
    image.resize(Math.round(image.width * scale), Math.round(image.height * scale));
  }
  const clean = await image.encodeJPEG(85);

  const adminClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error: uploadError } = await adminClient.storage
    .from('media')
    .upload(path, clean, { contentType: 'image/jpeg', upsert: false });
  if (uploadError) {
    return json({ error: { code: 'UNKNOWN', message: uploadError.message } }, 500);
  }

  return json({ data: { storage_path: path, width: image.width, height: image.height } }, 201);
});

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
