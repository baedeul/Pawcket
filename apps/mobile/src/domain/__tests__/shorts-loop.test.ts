import { describe, expect, it } from 'vitest';

import { buildShortsLoop } from '../shorts-loop';

const fresh = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }];

describe('buildShortsLoop', () => {
  it('cycles 0이면 fresh 그대로 (listKey = id)', () => {
    const out = buildShortsLoop({ fresh, cycles: 0, lastSeenAt: () => null, minUniqueForRecycle: 5 });
    expect(out.map((s) => s.listKey)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('임계 미만이면 리사이클하지 않는다 (E2E 시드 1개 보존)', () => {
    const out = buildShortsLoop({
      fresh: fresh.slice(0, 4),
      cycles: 3,
      lastSeenAt: () => 1,
      minUniqueForRecycle: 5,
    });
    expect(out).toHaveLength(4);
  });

  it('바퀴는 미시청 우선 → 본 지 오래된 순, tiebreak은 원래 인덱스', () => {
    const seen: Record<string, number> = { a: 300, c: 100, d: 200 }; // b·e 미시청
    const out = buildShortsLoop({
      fresh,
      cycles: 1,
      lastSeenAt: (id) => seen[id] ?? null,
      minUniqueForRecycle: 5,
    });
    expect(out.slice(5).map((s) => s.id)).toEqual(['b', 'e', 'c', 'd', 'a']);
  });

  it('여러 바퀴 — 키가 전 구간에서 유일하다', () => {
    const out = buildShortsLoop({ fresh, cycles: 2, lastSeenAt: () => null, minUniqueForRecycle: 5 });
    expect(out).toHaveLength(15);
    expect(new Set(out.map((s) => s.listKey)).size).toBe(15);
    expect(out[5]!.listKey).toBe('a:r1');
    expect(out[10]!.listKey).toBe('a:r2');
  });
});
