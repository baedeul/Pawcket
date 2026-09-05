import { describe, expect, it } from 'vitest';

import {
  clampCover,
  clampRange,
  coverTimeInOutput,
  editSummary,
  formatClock,
  initialRange,
  needsTrim,
  stripSampleTimes,
  TRIM_MAX_MS,
  TRIM_MIN_MS,
} from '../video-trim';

describe('initialRange', () => {
  it('60초 이하 원본은 전체, 초과는 앞 60초', () => {
    expect(initialRange(45_000)).toEqual({ startMs: 0, endMs: 45_000 });
    expect(initialRange(90_000)).toEqual({ startMs: 0, endMs: TRIM_MAX_MS });
  });
});

describe('clampRange', () => {
  const dur = 90_000;
  it('끝 핸들은 60초 상한에서 멈춘다 — 시작 핸들을 끌고 가지 않는다', () => {
    const r = clampRange({ startMs: 10_000, endMs: 85_000 }, dur, 'end');
    expect(r).toEqual({ startMs: 10_000, endMs: 70_000 });
  });
  it('시작 핸들도 60초 상한을 지킨다', () => {
    const r = clampRange({ startMs: 0, endMs: 80_000 }, dur, 'start');
    expect(r).toEqual({ startMs: 20_000, endMs: 80_000 });
  });
  it('최소 3초 — 핸들이 서로를 넘지 못한다', () => {
    expect(clampRange({ startMs: 50_000, endMs: 51_000 }, dur, 'start')).toEqual({ startMs: 48_000, endMs: 51_000 });
    expect(clampRange({ startMs: 50_000, endMs: 51_000 }, dur, 'end')).toEqual({ startMs: 50_000, endMs: 53_000 });
  });
  it('경계 밖(음수·원본 초과)은 잘린다', () => {
    expect(clampRange({ startMs: -5_000, endMs: 30_000 }, dur, 'start')).toEqual({ startMs: 0, endMs: 30_000 });
    expect(clampRange({ startMs: 60_000, endMs: 999_999 }, dur, 'end')).toEqual({ startMs: 60_000, endMs: 90_000 });
  });
  it('3초보다 짧은 원본은 전체가 유일한 구간', () => {
    expect(clampRange({ startMs: 0, endMs: 2_000 }, 2_000, 'end')).toEqual({ startMs: 0, endMs: 2_000 });
    expect(TRIM_MIN_MS).toBe(3_000);
  });
});

describe('stripSampleTimes', () => {
  it('각 칸 가운데를 고르고 원본 길이를 넘지 않는다', () => {
    const t = stripSampleTimes(12_000, 12);
    expect(t).toHaveLength(12);
    expect(t[0]).toBe(500);
    expect(t[11]).toBe(11_500);
    expect(Math.max(...t)).toBeLessThan(12_000);
  });
  it('빈 입력은 빈 배열', () => {
    expect(stripSampleTimes(0)).toEqual([]);
  });
});

describe('cover', () => {
  const range = { startMs: 10_000, endMs: 40_000 };
  it('구간 밖 커버는 구간 안으로', () => {
    expect(clampCover(2_000, range)).toBe(10_000);
    expect(clampCover(99_000, range)).toBe(40_000);
  });
  it('출력 파일 기준 시각 = 커버 − 시작', () => {
    expect(coverTimeInOutput(25_000, range)).toBe(15_000);
    expect(coverTimeInOutput(1_000, range)).toBe(0);
  });
});

describe('needsTrim · editSummary', () => {
  it('전체 구간(허용 오차 안)은 트림 아님', () => {
    expect(needsTrim({ startMs: 0, endMs: 44_980 }, 45_000)).toBe(false);
    expect(needsTrim({ startMs: 0, endMs: 30_000 }, 45_000)).toBe(true);
    expect(needsTrim({ startMs: 1_000, endMs: 45_000 }, 45_000)).toBe(true);
  });
  it('요약 플래그', () => {
    expect(
      editSummary({ sourceUri: 'f', durationMs: 45_000, range: { startMs: 0, endMs: 45_000 }, mute: true, coverMs: 0 }),
    ).toEqual({ trimmed: false, muted: true, coverPicked: false });
    expect(
      editSummary({ sourceUri: 'f', durationMs: 90_000, range: { startMs: 5_000, endMs: 50_000 }, mute: false, coverMs: 20_000 }),
    ).toEqual({ trimmed: true, muted: false, coverPicked: true });
  });
});

describe('formatClock', () => {
  it('m:ss, 내림', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(59_900)).toBe('0:59');
    expect(formatClock(61_000)).toBe('1:01');
  });
});
