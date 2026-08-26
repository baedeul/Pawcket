import { describe, expect, it } from 'vitest';

import { nextFeedPageParam, type FeedPageParam } from '../feed-paging';

const base = { lastPageLastCreatedAt: '2026-08-25T00:00:00Z', uniqueFetchedCount: 40, pageSize: 20 };
const next = (lastParam: FeedPageParam, lastPageCount: number, extra?: Partial<typeof base>) =>
  nextFeedPageParam({ ...base, ...extra, lastParam, lastPageCount });

describe('nextFeedPageParam', () => {
  it('팔로잉 가득 → keyset 전진', () => {
    expect(next({ phase: 'following' }, 20)).toEqual({
      phase: 'following',
      before: base.lastPageLastCreatedAt,
    });
  });
  it('팔로잉 언더필 → For You offset 0', () => {
    expect(next({ phase: 'following' }, 7)).toEqual({ phase: 'foryou', offset: 0 });
    expect(next({ phase: 'following' }, 0)).toEqual({ phase: 'foryou', offset: 0 });
  });
  it('For You 가득 → offset 전진', () => {
    expect(next({ phase: 'foryou', offset: 20 }, 20)).toEqual({ phase: 'foryou', offset: 40 });
  });
  it('For You 소진 + 코퍼스 ≥ 페이지 → 리사이클 1바퀴', () => {
    expect(next({ phase: 'foryou', offset: 40 }, 3)).toEqual({ phase: 'recycle', offset: 0, cycle: 1 });
  });
  it('임계 경계 — 고유 19건이면 종료, 20건이면 리사이클', () => {
    expect(next({ phase: 'foryou', offset: 0 }, 19, { uniqueFetchedCount: 19 })).toBeUndefined();
    expect(next({ phase: 'foryou', offset: 0 }, 0, { uniqueFetchedCount: 20 })).toEqual({
      phase: 'recycle',
      offset: 0,
      cycle: 1,
    });
  });
  it('리사이클 가득 → 같은 바퀴 offset 전진', () => {
    expect(next({ phase: 'recycle', offset: 0, cycle: 2 }, 20)).toEqual({
      phase: 'recycle',
      offset: 20,
      cycle: 2,
    });
  });
  it('리사이클 언더필(>0) → 다음 바퀴 offset 0', () => {
    expect(next({ phase: 'recycle', offset: 20, cycle: 2 }, 5)).toEqual({
      phase: 'recycle',
      offset: 0,
      cycle: 3,
    });
  });
  it('리사이클 0건 → 종료 (빈 코퍼스 refetch 루프 방지)', () => {
    expect(next({ phase: 'recycle', offset: 0, cycle: 3 }, 0)).toBeUndefined();
  });
});
