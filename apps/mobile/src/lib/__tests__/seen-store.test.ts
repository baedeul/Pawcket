import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const kv = new Map<string, string>();
vi.mock('../auth-storage', () => ({
  authStorage: {
    getItem: async (k: string) => kv.get(k) ?? null,
    setItem: async (k: string, v: string) => void kv.set(k, v),
    removeItem: async (k: string) => void kv.delete(k),
  },
}));

import {
  __resetForTest,
  ensureHydrated,
  isSeen,
  lastSeenAt,
  markSeen,
  seenIdsForServer,
} from '../seen-store';

describe('seen-store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    kv.clear();
    __resetForTest();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('markSeen은 처음 보는 id만 돌려준다 (계측 게이트)', () => {
    expect(markSeen(['a', 'b'])).toEqual(['a', 'b']);
    expect(markSeen(['b', 'c'])).toEqual(['c']);
    expect(isSeen('a')).toBe(true);
    expect(lastSeenAt('a')).not.toBeNull();
  });

  it('재마킹은 최근순으로 끌어올린다 — seenIdsForServer는 최근 본 것부터', () => {
    markSeen(['a']);
    markSeen(['b']);
    markSeen(['a']); // a를 다시 봄
    expect(seenIdsForServer()).toEqual(['a', 'b']);
  });

  it('LRU 캡 500 — 넘치면 가장 오래 본 것부터 축출', () => {
    for (let i = 0; i < 505; i++) markSeen([`p${i}`]);
    expect(isSeen('p0')).toBe(false);
    expect(isSeen('p4')).toBe(false);
    expect(isSeen('p5')).toBe(true);
    expect(seenIdsForServer(1000)).toHaveLength(500);
  });

  it('seenIdsForServer cap이 적용된다', () => {
    for (let i = 0; i < 10; i++) markSeen([`p${i}`]);
    expect(seenIdsForServer(3)).toEqual(['p9', 'p8', 'p7']);
  });

  it('persist(디바운스) → hydrate 왕복', async () => {
    markSeen(['a', 'b']);
    await vi.advanceTimersByTimeAsync(2500); // 디바운스 통과
    expect(kv.get('pawcket-seen-content')).toBeTruthy();
    __resetForTest();
    expect(isSeen('a')).toBe(false);
    await ensureHydrated();
    expect(isSeen('a')).toBe(true);
    expect(isSeen('b')).toBe(true);
  });

  it('손상된 저장분은 버리고 빈 상태로 시작한다', async () => {
    kv.set('pawcket-seen-content', 'not-json');
    await ensureHydrated();
    expect(seenIdsForServer()).toEqual([]);
  });
});
