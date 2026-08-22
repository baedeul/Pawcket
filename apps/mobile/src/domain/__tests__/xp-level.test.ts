import { describe, expect, it } from 'vitest';

import { levelForXp, levelProgress, xpForLevel } from '../xp-level';

describe('xp-level — 서버 level_for_xp와 같은 식', () => {
  it('임계치: 0→1, 100→2, 300→3, 600→4', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(99)).toBe(1);
    expect(levelForXp(100)).toBe(2);
    expect(levelForXp(300)).toBe(3);
    expect(levelForXp(600)).toBe(4);
  });
  it('xpForLevel은 levelForXp의 역함수다', () => {
    for (let l = 1; l <= 10; l++) expect(levelForXp(xpForLevel(l))).toBe(l);
  });
  it('levelProgress는 구간 내 비율을 준다', () => {
    const p = levelProgress(200); // L2 구간 100~300
    expect(p.level).toBe(2);
    expect(p.next).toBe(300);
    expect(p.ratio).toBeCloseTo(0.5);
  });
});
