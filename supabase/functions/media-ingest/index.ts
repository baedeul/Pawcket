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
  // 실패 이유를 남긴다. 이 함수가 400을 6번 내는 동안 로그에는 'POST | 400'뿐이어서
  // 원인을 좁히는 데 DB·스토리지를 전부 뒤져야 했다(실기 QA에서 확인).
  if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) {
    console.error(`media-ingest reject: size ${buf.byteLength} (max ${MAX_BYTES})`);
    return json(
      {
        error: {
          code: 'MEDIA_REJECTED',
          message: buf.byteLength === 0 ? '사진이 비어 있어요.' : '사진이 너무 커요 (최대 10MB).',
        },
      },
      400,
    );
  }

  // 디코드 → 재인코딩: 원본 컨테이너의 EXIF/GPS/메이커노트가 결과물에 존재할 수 없다.
  // Image.decode가 실제로 받는 형식은 **PNG · JPEG · 리틀엔디언 TIFF** 셋뿐이다.
  // (imagescript@1.3.0의 MAGIC_NUMBERS는 넷을 갖지만 GIF는 Image.decode가 아니라
  //  최상위 decode()에서만 처리되고, isTIFF는 II*\0만 보므로 빅엔디언 TIFF도 튕긴다.
  //  진짜 HEIC 파일로 재현 확인: 'Unsupported image type' throw.)
  // HEIC/AVIF는 선두가 ftyp 박스 크기(00 00 00 xx)라 세 판별식에 걸릴 수학적 경로가 없다.
  // 아이폰 기본 촬영 형식이 HEIC이고 피커가 원본 컨테이너를 그대로 주는 경로가 있어
  // 여기서 전부 걸린다 — 클라이언트는 pickPhoto()가 Compatible 모드로 받아 오게 해 두었다.
  let image: Image;
  try {
    const decoded = await Image.decode(buf);
    if (decoded instanceof Image) {
      image = decoded;
    } else {
      console.error(`media-ingest reject: not a still image (${describe(buf)})`);
      return json(
        { error: { code: 'MEDIA_REJECTED', message: '이 사진 형식은 지원하지 않아요.' } },
        400,
      );
    }
  } catch (cause) {
    console.error(`media-ingest reject: decode failed (${describe(buf)}) — ${cause}`);
    return json(
      { error: { code: 'MEDIA_REJECTED', message: '이 사진 형식은 지원하지 않아요.' } },
      400,
    );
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

/** 앞부분 바이트로 형식을 짚어 로그에 남긴다 — 다음 실패는 한 줄로 진단된다 */
function describe(buf: Uint8Array): string {
  const magic = Array.from(buf.slice(0, 4))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  // ftyp 박스의 브랜드(heic/heix/mif1…)는 8~12바이트에 있다
  const brand = new TextDecoder().decode(buf.slice(4, 12));
  if (brand.startsWith('ftyp')) return `container ${brand.slice(4).trim()} (${buf.byteLength}B)`;
  if (magic.startsWith('ffd8')) return `jpeg (${buf.byteLength}B)`;
  if (magic.startsWith('89504e47')) return `png (${buf.byteLength}B)`;
  return `magic ${magic} (${buf.byteLength}B)`;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
