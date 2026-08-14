// 통합: media-ingest EXIF/GPS 소거 검증 (Design §8.2-⑤, FR-12, PRD 12.2)
// 실행 조건: 로컬 스택 필요 —
//   MEDIA_INGEST_URL   (예: http://127.0.0.1:54321/functions/v1/media-ingest)
//   MEDIA_INGEST_TOKEN (테스트 사용자 JWT)
//   SUPABASE_URL       (storage 공개 URL 조립용)
// 미설정 시 skip — CI db 잡에서 functions serve와 함께 실행한다.
import { describe, expect, it } from 'vitest';

const INGEST_URL = process.env.MEDIA_INGEST_URL;
const TOKEN = process.env.MEDIA_INGEST_TOKEN;
const SUPABASE_URL = process.env.SUPABASE_URL;

/** 8x8 유효 JPEG — imagescript로 직접 인코딩(디코더 호환 보장, deno eval 산출) */
const TINY_JPEG_B64 =
  '/9j/4AAQSkZJRgABAgAAAQABAAD/wAARCAAIAAgDAREAAhEBAxEB/9sAQwADAgIDAgIDAwMDBAMDBAUIBQUEBAUKBwcGCAwKDAwLCgsLDQ4SEA0OEQ4LCxAWEBETFBUVFQwPFxgWFBgSFBUU/9sAQwEDBAQFBAUJBQUJFA0LDRQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQU/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0uv4SP67P/9k=';

/** SOI 뒤에 APP1 Exif 세그먼트(GPS 문자열 포함)를 주입한 픽스처 생성 */
function buildGpsJpegFixture(): Uint8Array {
  const base = Uint8Array.from(Buffer.from(TINY_JPEG_B64, 'base64'));
  const payload = new TextEncoder().encode(
    'Exif\0\0MM\0*fake-tiff GPSLatitude=37.5665 GPSLongitude=126.9780',
  );
  const segment = new Uint8Array(4 + payload.length);
  segment[0] = 0xff;
  segment[1] = 0xe1; // APP1
  const len = payload.length + 2;
  segment[2] = (len >> 8) & 0xff;
  segment[3] = len & 0xff;
  segment.set(payload, 4);

  const out = new Uint8Array(base.length + segment.length);
  out.set(base.subarray(0, 2), 0); // SOI
  out.set(segment, 2);
  out.set(base.subarray(2), 2 + segment.length);
  return out;
}

const hasMarker = (bytes: Uint8Array, ascii: string): boolean => {
  const needle = new TextEncoder().encode(ascii);
  outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (bytes[i + j] !== needle[j]) continue outer;
    }
    return true;
  }
  return false;
};

describe('EXIF 픽스처 자체 검증 (항상 실행)', () => {
  it('픽스처에 Exif·GPS 마커가 실제로 존재한다', () => {
    const fixture = buildGpsJpegFixture();
    expect(hasMarker(fixture, 'Exif')).toBe(true);
    expect(hasMarker(fixture, 'GPSLatitude')).toBe(true);
    expect(fixture[0]).toBe(0xff);
    expect(fixture[1]).toBe(0xd8); // 유효 SOI 유지
  });
});

// STORAGE_AVAILABLE: 이 머신은 storage-api 컨테이너가 부팅 불가(로그 0줄) — 업로드 성공
// 케이스는 CI에서 돈다. 로컬은 scripts/integration-functions.sh가 컨테이너 유무로 결정.
describe.skipIf(
  !INGEST_URL || !TOKEN || !SUPABASE_URL || process.env.STORAGE_AVAILABLE !== '1',
)(
  'media-ingest 통합 — 저장본에서 EXIF/GPS 전량 소거',
  () => {
    it('GPS EXIF 사진 업로드 → 저장본에 Exif 마커 부재', async () => {
      const fixture = buildGpsJpegFixture();
      const response = await fetch(INGEST_URL!, {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN}` },
        // TS 5.9 lib.dom은 Uint8Array<ArrayBufferLike>를 BodyInit으로 안 받는다 — 사본으로 좁힌다
        body: new Uint8Array(fixture).buffer as ArrayBuffer,
      });
      expect(response.status).toBe(201);
      const { data } = (await response.json()) as { data: { storage_path: string } };
      expect(data.storage_path).toBeTruthy();

      const stored = await fetch(
        `${SUPABASE_URL}/storage/v1/object/public/media/${data.storage_path}`,
      );
      expect(stored.status).toBe(200);
      const bytes = new Uint8Array(await stored.arrayBuffer());

      expect(hasMarker(bytes, 'Exif')).toBe(false); // ★ 핵심 assert (PRD 12.2)
      expect(hasMarker(bytes, 'GPSLatitude')).toBe(false);
      expect(bytes[0]).toBe(0xff);
      expect(bytes[1]).toBe(0xd8); // 여전히 유효 JPEG
    }, 30_000);
  },
);
