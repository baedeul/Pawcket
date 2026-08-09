import { afterEach, describe, expect, it } from 'vitest';

import { newIdempotencyKey } from '../uuid';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** 실기기(RN/Hermes)에는 전역 crypto가 없다. 그 환경을 재현한다. */
function withoutWebCrypto(run: () => void): void {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
  try {
    run();
  } finally {
    if (original) Object.defineProperty(globalThis, 'crypto', original);
    else delete (globalThis as { crypto?: unknown }).crypto;
  }
}

describe('newIdempotencyKey', () => {
  afterEach(() => {
    expect(typeof globalThis.crypto).toBe('object'); // 테스트가 전역을 되돌렸는지 확인
  });

  it('crypto가 있으면 v4 형식을 돌려준다', () => {
    expect(newIdempotencyKey()).toMatch(V4);
  });

  it('crypto가 없어도 던지지 않고 v4 형식을 돌려준다', () => {
    withoutWebCrypto(() => {
      for (let i = 0; i < 200; i += 1) {
        expect(newIdempotencyKey()).toMatch(V4);
      }
    });
  });

  it('폴백 경로도 값이 겹치지 않는다', () => {
    withoutWebCrypto(() => {
      const keys = new Set(Array.from({ length: 1000 }, () => newIdempotencyKey()));
      expect(keys.size).toBe(1000);
    });
  });
});
