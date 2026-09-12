import { describe, expect, it } from 'vitest';

import { toLocalISODate } from '../date';

describe('toLocalISODate', () => {
  it('로컬 자정도 그 날짜다 — UTC 변환으로 전날이 되지 않는다', () => {
    expect(toLocalISODate(new Date(2000, 0, 15, 0, 0, 0))).toBe('2000-01-15');
  });
  it('하루의 마지막 분도 같은 날짜다', () => {
    expect(toLocalISODate(new Date(2000, 11, 31, 23, 59, 59))).toBe('2000-12-31');
  });
  it('한 자리 월·일은 0으로 채운다', () => {
    expect(toLocalISODate(new Date(2024, 2, 5, 12))).toBe('2024-03-05');
  });
  it('UTC+ 타임존이면 toISOString 절단과 결과가 달라진다 (회귀 대상 그 자체)', () => {
    const d = new Date(2000, 0, 15, 0, 0, 0);
    if (d.getTimezoneOffset() < 0) {
      expect(d.toISOString().slice(0, 10)).toBe('2000-01-14');
    }
    expect(toLocalISODate(d)).toBe('2000-01-15');
  });
});
