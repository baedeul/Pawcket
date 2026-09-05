// Domain: 숏폼 편집 초안 — 트림 구간·커버 시각·음소거 (순수 함수, vitest 대상)
//
// 서버(video-ingest)가 60.5초까지만 받으므로 최대 60초. 최소 3초는 "실수로 1초짜리
// 조각을 올리는" 경험을 막는 UX 하한. 화면(ShortEditorScreen)은 핸들을 움직일 때마다
// clampRange를 부르고, 업로드 서비스는 needsTrim으로 FFmpeg 단계를 건너뛸지 정한다.
export const TRIM_MIN_MS = 3_000;
export const TRIM_MAX_MS = 60_000;
/** 원본 길이와 구간 끝의 차이가 이 안이면 "자르지 않음"으로 본다(부동소수 duration 흡수) */
const TOLERANCE_MS = 50;

export interface TrimRange {
  startMs: number;
  endMs: number;
}

/** 편집 화면의 출력 — 파일은 아직 만들지 않는다(업로드 시점에 FFmpeg 1회) */
export interface ShortDraft {
  sourceUri: string;
  durationMs: number;
  range: TrimRange;
  mute: boolean;
  /** 원본 기준 커버 프레임 시각 — 항상 range 안 */
  coverMs: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** 처음 열었을 때의 구간 — 앞에서부터 최대 60초 */
export function initialRange(durationMs: number): TrimRange {
  return { startMs: 0, endMs: Math.min(Math.max(durationMs, 0), TRIM_MAX_MS) };
}

/**
 * 핸들 하나를 움직인 결과를 규칙 안으로 되돌린다.
 * - 0 ≤ start < end ≤ duration
 * - 길이 ≥ TRIM_MIN_MS (원본이 그보다 짧으면 원본 전체)
 * - 길이 ≤ TRIM_MAX_MS — 움직인 핸들이 멈춘다(반대 핸들을 끌고 가지 않는다)
 */
export function clampRange(next: TrimRange, durationMs: number, handle: 'start' | 'end'): TrimRange {
  const dur = Math.max(durationMs, 0);
  const minLen = Math.min(TRIM_MIN_MS, dur);
  let { startMs, endMs } = next;
  if (handle === 'start') {
    endMs = clamp(endMs, 0, dur);
    startMs = clamp(startMs, 0, endMs - minLen);
    startMs = Math.max(startMs, endMs - TRIM_MAX_MS);
  } else {
    startMs = clamp(startMs, 0, dur);
    endMs = clamp(endMs, startMs + minLen, dur);
    endMs = Math.min(endMs, startMs + TRIM_MAX_MS);
  }
  return { startMs, endMs };
}

/** 프레임 스트립 샘플 시각(ms) — 각 칸의 가운데 */
export function stripSampleTimes(durationMs: number, count = 12): number[] {
  if (durationMs <= 0 || count <= 0) return [];
  const bucket = durationMs / count;
  return Array.from({ length: count }, (_, i) => Math.floor(bucket * i + bucket / 2));
}

/** 커버는 항상 선택 구간 안 — 구간이 바뀌면 이걸로 되돌린다 */
export function clampCover(coverMs: number, range: TrimRange): number {
  return clamp(coverMs, range.startMs, range.endMs);
}

/** 트림 결과 파일 기준의 커버 시각 */
export function coverTimeInOutput(coverMs: number, range: TrimRange): number {
  return Math.max(0, clampCover(coverMs, range) - range.startMs);
}

export function needsTrim(range: TrimRange, durationMs: number): boolean {
  return range.startMs > TOLERANCE_MS || range.endMs < durationMs - TOLERANCE_MS;
}

export function rangeLengthMs(range: TrimRange): number {
  return Math.max(0, range.endMs - range.startMs);
}

/** 계측·요약 라벨용 편집 플래그 */
export function editSummary(draft: ShortDraft): { trimmed: boolean; muted: boolean; coverPicked: boolean } {
  return {
    trimmed: needsTrim(draft.range, draft.durationMs),
    muted: draft.mute,
    coverPicked: Math.abs(draft.coverMs - draft.range.startMs) > TOLERANCE_MS,
  };
}

/** 0:07 · 1:00 — 초 단위 반올림이 아니라 내림(59.9초를 1:00으로 보이지 않게) */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
