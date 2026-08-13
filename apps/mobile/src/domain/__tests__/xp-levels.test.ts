// Domain: XP 레벨 곡선 — 서버(0016 level_for_xp)와 형식 동기화
import { describe, expect, it } from 'vitest';

import { levelForXp, xpForLevel } from '../xp-levels';

describe('levelForXp', () => {
  it('경계값이 서버 곡선과 일치한다 (50·n·(n-1))', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(99)).toBe(1);
    expect(levelForXp(100)).toBe(2); // Lv2 = 100
    expect(levelForXp(999)).toBe(4);
    expect(levelForXp(1000)).toBe(5); // Lv5 = 1,000
    expect(levelForXp(4500)).toBe(10); // Lv10 = 4,500
  });

  it('음수 XP는 Lv1 (서버 greatest와 동일)', () => {
    expect(levelForXp(-50)).toBe(1);
  });

  it('xpForLevel은 levelForXp의 역경계다', () => {
    for (const level of [2, 5, 10, 20]) {
      expect(levelForXp(xpForLevel(level))).toBe(level);
      expect(levelForXp(xpForLevel(level) - 1)).toBe(level - 1);
    }
  });
});
