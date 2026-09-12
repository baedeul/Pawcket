// 통합: video-ingest 위치 메타 검증 + og-card 공유 미리보기 (Design v2.0 §8.1, 🔴#1)
// 실행 조건: 로컬 스택 + `supabase functions serve` —
//   FUNCTIONS_URL       (예: http://127.0.0.1:54321/functions/v1)
//   MEDIA_INGEST_TOKEN  (테스트 사용자 JWT — EXIF 테스트와 공유)
// 미설정 시 skip — CI db 잡에서 EXIF 테스트와 함께 실행한다.
//
// 픽스처는 재생 가능한 영상이 아니라 video-ingest가 실제로 파싱하는 구조(ftyp → moov{mvhd, trak/mdia/hdlr 'vide'} →
// mdat 박스 트리·바이너리 부분열)를 정확히 재현한 최소 바이트다 — 검증 대상이 그 파서다 (0039 시점에 박스 워크로 강화, #31).
import { describe, expect, it } from 'vitest';

// user worker 콜드스타트(Deno 컴파일)가 요청당 수 초 걸린다 — 여유 타임아웃
const T = { timeout: 30_000 };

const FUNCTIONS_URL = process.env.FUNCTIONS_URL;
const TOKEN = process.env.MEDIA_INGEST_TOKEN;
/** 이 머신은 storage-api 컨테이너가 부팅 불가(로그 0줄) — 저장 성공 케이스는 CI에서 돈다 */
const STORAGE = process.env.STORAGE_AVAILABLE === '1';

const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const cc = (s: string) => s.split('').map((c) => c.charCodeAt(0));
/** size(4)+type(4)+payload — video-ingest의 mp4.ts가 걷는 실제 박스 형태 */
const box = (type: string, payload: number[]) => [...u32(8 + payload.length), ...cc(type), ...payload];

/** mvhd v0: version+flags(4) creation(4) modification(4) timescale(4) duration(4) */
function mvhd(timescale: number, duration: number): number[] {
  return box('mvhd', [0, 0, 0, 0, ...u32(0), ...u32(0), ...u32(timescale), ...u32(duration)]);
}
/** 재생 가능 판정에 필요한 최소 트랙: trak → mdia → hdlr('vide') */
function videoTrack(): number[] {
  return box('trak', box('mdia', box('hdlr', [0, 0, 0, 0, 0, 0, 0, 0, ...cc('vide'), 0, 0, 0, 0])));
}

function buildMp4(input: { seconds: number; withLocationAtom?: boolean }): Uint8Array {
  const bytes = [
    ...box('ftyp', [...cc('isom'), 0, 0, 0, 0]),
    ...box('moov', [...mvhd(1000, Math.round(input.seconds * 1000)), ...videoTrack()]),
  ];
  if (input.withLocationAtom) {
    // iOS·Android 촬영 영상의 ISO 6709 위치 태그 '©xyz' (위치 스캔은 부분열 검색이라 위치 무관)
    bytes.push(0xa9, 0x78, 0x79, 0x7a, 0x00, 0x0c, 0x15, 0xc7);
    bytes.push(...new TextEncoder().encode('+37.56+126.97/'));
  }
  bytes.push(...box('mdat', [0, 0, 0, 0]));
  return Uint8Array.from(bytes);
}

async function ingest(body: Uint8Array): Promise<Response> {
  return fetch(`${FUNCTIONS_URL}/video-ingest`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/octet-stream' },
    body: body as unknown as BodyInit,
  });
}

describe.skipIf(!FUNCTIONS_URL || !TOKEN)('video-ingest 위치 메타 검증 (PRD §12.2)', () => {
  it('위치 atom(©xyz)이 남은 영상은 저장되지 않는다 — VIDEO_REJECTED', T, async () => {
    const res = await ingest(buildMp4({ seconds: 10, withLocationAtom: true }));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('VIDEO_REJECTED');
    expect(body.error.message).toContain('location');
  });

  it('60초 초과 영상을 거부한다', T, async () => {
    const res = await ingest(buildMp4({ seconds: 61 }));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VIDEO_REJECTED');
  });

  it('mp4가 아닌 바이트를 거부한다', T, async () => {
    const res = await ingest(new TextEncoder().encode('not a video at all'));
    expect(res.status).toBe(400);
  });

  it.skipIf(!STORAGE)('깨끗한 영상은 저장되고 storage_path·duration을 반환한다', T, async () => {
    const res = await ingest(buildMp4({ seconds: 30 }));
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      data: { storage_path: string; duration_seconds: number };
    };
    expect(body.data.storage_path).toMatch(/\.mp4$/);
    expect(body.data.duration_seconds).toBeCloseTo(30, 1);
  });
});

describe.skipIf(!FUNCTIONS_URL || !TOKEN)('og-card 공유 미리보기', () => {
  it('존재하는 펫 handle은 OG 태그 HTML을 반환한다', T, async () => {
    // 테스트 사용자가 만든 펫 (스크립트가 E2E_OG_HANDLE로 전달)
    const handle = process.env.E2E_OG_HANDLE ?? 'og_test_pet';
    const res = await fetch(`${FUNCTIONS_URL}/og-card/@${handle}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('og:title');
    expect(html).toContain(handle);
  });

  it('게시물 경로 /p/{id}도 미리보기를 반환한다', T, async () => {
    const postId = process.env.E2E_OG_POST_ID;
    if (!postId) return; // 게시물 준비 스크립트 없이 실행된 경우
    const res = await fetch(`${FUNCTIONS_URL}/og-card/p/${postId}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('og:title');
  });

  it('미존재 handle은 404', T, async () => {
    const res = await fetch(`${FUNCTIONS_URL}/og-card/@definitely_not_a_pet_xyz`);
    expect(res.status).toBe(404);
  });
});
