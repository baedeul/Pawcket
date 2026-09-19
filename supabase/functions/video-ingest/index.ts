// Edge Function: video-ingest — 숏폼 영상 업로드의 유일한 경로 (Design v2.0 §2.2·§4, PRD v2.0 §12.2)
// 역할: JWT 검증 → rate limit(5/h) → 크기·형식 검증 → ★MP4 위치 메타데이터 잔존 검증(잔존 시 거부)
//       → Storage 저장. 서버는 재인코딩하지 않는다 — 소거는 클라이언트 재인코딩이 담당하고,
//       서버는 "위치 정보가 남은 파일은 저장되지 않는다"를 강제한다 (§12.2 개정 원칙).
// media-ingest 골격 복제. ffmpeg 불사용 — MP4 box 파서(순수 바이너리 스캔)로 충분하다.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { inspectMp4, isMp4 } from './mp4.ts';

const MAX_BYTES = 60 * 1024 * 1024; // 60MB (PRD §21 — 720p·60초 상한과 정합)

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

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const { error: rateError } = await admin.rpc('check_rate_limit', {
    p_action: 'video_ingest',
    p_limit: 5,
    p_window: '1 hour',
    p_user_id: userId,
  });
  if (rateError) {
    return json({ error: { code: 'RATE_LIMITED', message: 'too many uploads' } }, 429);
  }

  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) {
    console.error(`video-ingest reject: size ${buf.byteLength} (max ${MAX_BYTES})`);
    return json({ error: { code: 'VIDEO_REJECTED', message: 'invalid size' } }, 400);
  }
  if (!isMp4(buf)) {
    console.error(`video-ingest reject: not mp4 (head ${Array.from(buf.slice(0, 12)).map((b) => b.toString(16).padStart(2, '0')).join(' ')})`);
    return json({ error: { code: 'VIDEO_REJECTED', message: 'mp4 only' } }, 400);
  }

  // ★ 위치 메타데이터 잔존 검증 — 클라이언트 재인코딩을 신뢰하지 않는다 (PRD §12.2)
  const leak = findLocationMetadata(buf);
  if (leak) {
    console.error(`video-ingest reject: location metadata (${leak})`);
    return json(
      { error: { code: 'VIDEO_REJECTED', message: `location metadata present (${leak})` } },
      400,
    );
  }

  // 박스 트리를 실제로 걷는다 (#31): moov 직속 mvhd의 길이 + 'vide' 트랙 존재
  const info = inspectMp4(buf);
  if (!info.hasMoov || !info.hasVideoTrack || !info.hasMdat) {
    console.error(`video-ingest reject: structure moov=${info.hasMoov} video=${info.hasVideoTrack} mdat=${info.hasMdat}`);
    return json({ error: { code: 'VIDEO_REJECTED', message: 'not a playable mp4 (no video track or media data)' } }, 400);
  }
  const duration = info.durationSeconds;
  if (duration == null || duration <= 0 || duration > 60.5) {
    console.error(`video-ingest reject: duration ${duration}`);
    return json({ error: { code: 'VIDEO_REJECTED', message: 'duration must be <= 60s' } }, 400);
  }

  const id = crypto.randomUUID();
  const path = `${userId}/${id}.mp4`;
  const { error: uploadError } = await admin.storage
    .from('media')
    .upload(path, buf, { contentType: 'video/mp4', upsert: false });
  if (uploadError) {
    return json({ error: { code: 'UNKNOWN', message: uploadError.message } }, 500);
  }

  // poster는 V1 미생성(서버 디코딩 없이 불가) — 클라이언트가 첫 프레임을 그리거나
  // 별도 이미지 업로드(media-ingest)로 poster_path를 채운다 (Design v2.0 §4)
  return json({ data: { storage_path: path, duration_seconds: duration } }, 201);
});

/**
 * 위치 메타데이터 스캔:
 * - ISO 6709 좌표 atom '©xyz'(0xA9 78 79 7A) — iOS·Android 촬영 영상의 표준 위치 태그
 * - Apple 'com.apple.quicktime.location.ISO6709' 키 (keys/mdta 경로)
 * 전체 바이너리 부분열 검색 — mdat 내부 오탐 가능성은 낮고, 오탐이어도 거부(보수적)가 안전하다.
 */
function findLocationMetadata(buf: Uint8Array): string | null {
  if (indexOfBytes(buf, new Uint8Array([0xa9, 0x78, 0x79, 0x7a])) >= 0) return 'xyz atom';
  const appleKey = new TextEncoder().encode('com.apple.quicktime.location');
  if (indexOfBytes(buf, appleKey) >= 0) return 'quicktime location key';
  return null;
}

function indexOfBytes(haystack: Uint8Array, needle: Uint8Array): number {
  outer: for (let i = 0; i <= haystack.byteLength - needle.byteLength; i++) {
    for (let j = 0; j < needle.byteLength; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
