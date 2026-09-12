// MP4(ISO BMFF) 최소 파서 — video-ingest 검증용 (외부 점검 #31, 2026-09-12)
//
// 이전 검증은 offset 4의 'ftyp' 시그니처와 파일 어디든 처음 나오는 'mvhd' 문자열뿐이었다.
// 그래서 (a) 'mvhd' 4바이트가 mdat 안에 우연히/고의로 먼저 나오면 엉뚱한 길이를 읽고,
// (b) 재생 트랙이 없는 껍데기(ftyp + 조작된 mvhd)도 통과했다.
// 여기서는 박스 트리를 실제로 걷는다: 최상위 ftyp → moov → (mvhd, trak → mdia → hdlr).
// 길이는 moov 직속 mvhd에서만 읽고, hdlr가 'vide'인 trak이 하나 이상 있어야 한다.
// 잘못된 크기(0 미만·경계 초과)를 만나면 그 자리에서 걷기를 멈춘다 — 관대하게 해석하지 않는다.

export interface Box {
  type: string;
  /** 박스 시작 오프셋 (헤더 포함) */
  start: number;
  /** 박스 전체 크기 (헤더 포함) */
  size: number;
  /** 헤더 길이 — 8, 또는 64bit largesize면 16 */
  header: number;
}

export interface Mp4Info {
  hasMoov: boolean;
  hasMdat: boolean;
  hasVideoTrack: boolean;
  durationSeconds: number | null;
}

function fourcc(buf: Uint8Array, at: number): string {
  return String.fromCharCode(buf[at], buf[at + 1], buf[at + 2], buf[at + 3]);
}

/** [start, end) 구간의 박스 목록. 형식이 깨진 지점부터는 읽지 않는다. */
export function readBoxes(buf: Uint8Array, start: number, end: number): Box[] {
  const boxes: Box[] = [];
  let off = start;
  while (off + 8 <= end) {
    const view = new DataView(buf.buffer, buf.byteOffset + off, end - off);
    let size = view.getUint32(0);
    const type = fourcc(buf, off + 4);
    let header = 8;
    if (size === 1) {
      if (off + 16 > end) break;
      size = Number(view.getBigUint64(8));
      header = 16;
    } else if (size === 0) {
      size = end - off; // 파일 끝까지
    }
    if (size < header || off + size > end) break;
    boxes.push({ type, start: off, size, header });
    off += size;
  }
  return boxes;
}

/** 첫 최상위 박스가 ftyp이어야 MP4로 본다 */
export function isMp4(buf: Uint8Array): boolean {
  const top = readBoxes(buf, 0, buf.byteLength);
  return top.length > 0 && top[0].type === 'ftyp';
}

function child(buf: Uint8Array, parent: Box, type: string): Box | undefined {
  return readBoxes(buf, parent.start + parent.header, parent.start + parent.size).find(
    (b) => b.type === type,
  );
}

/** mvhd 페이로드에서 재생 시간(초). version 0(32bit)·1(64bit). */
function mvhdDuration(buf: Uint8Array, box: Box): number | null {
  const payload = box.size - box.header;
  const view = new DataView(buf.buffer, buf.byteOffset + box.start + box.header, payload);
  const version = view.getUint8(0);
  if (version === 1) {
    if (payload < 32) return null;
    const timescale = view.getUint32(20);
    const duration = Number(view.getBigUint64(24));
    return timescale > 0 ? duration / timescale : null;
  }
  if (payload < 20) return null;
  const timescale = view.getUint32(12);
  const duration = view.getUint32(16);
  return timescale > 0 ? duration / timescale : null;
}

/** trak → mdia → hdlr.handler_type == 'vide' */
function isVideoTrack(buf: Uint8Array, trak: Box): boolean {
  const mdia = child(buf, trak, 'mdia');
  if (!mdia) return false;
  const hdlr = child(buf, mdia, 'hdlr');
  if (!hdlr) return false;
  // hdlr 페이로드: version+flags(4) pre_defined(4) handler_type(4) …
  const at = hdlr.start + hdlr.header + 8;
  if (at + 4 > hdlr.start + hdlr.size) return false;
  return fourcc(buf, at) === 'vide';
}

export function inspectMp4(buf: Uint8Array): Mp4Info {
  const top = readBoxes(buf, 0, buf.byteLength);
  const moov = top.find((b) => b.type === 'moov');
  const hasMdat = top.some((b) => b.type === 'mdat');
  if (!moov) return { hasMoov: false, hasMdat, hasVideoTrack: false, durationSeconds: null };

  const children = readBoxes(buf, moov.start + moov.header, moov.start + moov.size);
  const mvhd = children.find((b) => b.type === 'mvhd');
  const hasVideoTrack = children
    .filter((b) => b.type === 'trak')
    .some((trak) => isVideoTrack(buf, trak));
  return {
    hasMoov: true,
    hasMdat,
    hasVideoTrack,
    durationSeconds: mvhd ? mvhdDuration(buf, mvhd) : null,
  };
}
