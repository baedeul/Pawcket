import { describe, expect, it } from 'vitest';

import { formatRelativeTime } from '../relative-time';

// 고정 기준 시각 — 로컬 타임존 의존을 피하려고 연·월·일 검증도 같은 로컬 축에서 만든다
const NOW = new Date(2026, 7, 25, 12, 0, 0); // 2026-08-25 12:00 local

const at = (msAgo: number) => new Date(NOW.getTime() - msAgo).toISOString();

describe('formatRelativeTime', () => {
  it('60초 미만은 방금 전', () => {
    expect(formatRelativeTime(at(0), NOW)).toBe('방금 전');
    expect(formatRelativeTime(at(59_000), NOW)).toBe('방금 전');
  });
  it('분 단위 (경계 60초)', () => {
    expect(formatRelativeTime(at(60_000), NOW)).toBe('1분 전');
    expect(formatRelativeTime(at(59 * 60_000), NOW)).toBe('59분 전');
  });
  it('시간 단위 (경계 60분·24시간 직전)', () => {
    expect(formatRelativeTime(at(60 * 60_000), NOW)).toBe('1시간 전');
    expect(formatRelativeTime(at(23 * 3_600_000 + 59 * 60_000), NOW)).toBe('23시간 전');
  });
  it('일 단위 (경계 24시간·7일 직전)', () => {
    expect(formatRelativeTime(at(24 * 3_600_000), NOW)).toBe('1일 전');
    expect(formatRelativeTime(at(6 * 86_400_000 + 3_600_000), NOW)).toBe('6일 전');
  });
  it('7일 이상 같은 해는 월·일', () => {
    expect(formatRelativeTime(new Date(2026, 0, 3, 9, 0, 0).toISOString(), NOW)).toBe('1월 3일');
  });
  it('해가 다르면 연도 포함', () => {
    expect(formatRelativeTime(new Date(2025, 11, 31, 9, 0, 0).toISOString(), NOW)).toBe(
      '2025년 12월 31일',
    );
  });
  it('미래 시각(시계 편차)은 방금 전', () => {
    expect(formatRelativeTime(at(-5_000), NOW)).toBe('방금 전');
  });
  it('파싱 불가 입력은 빈 문자열', () => {
    expect(formatRelativeTime('not-a-date', NOW)).toBe('');
  });
});
