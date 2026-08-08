import { describe, expect, it } from 'vitest';
import {
  canTransition,
  memorialOptInAvailable,
  suggestionsAllowed,
} from '../pet-lifecycle';

const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n));

describe('pet-lifecycle canTransition (Design §3.3)', () => {
  it('active → memorial/transferred 허용', () => {
    expect(canTransition('active', 'memorial', null)).toBe(true);
    expect(canTransition('active', 'transferred', null)).toBe(true);
  });

  it('memorial → active는 7일 내에만 (되돌리기 창)', () => {
    expect(canTransition('memorial', 'active', day(0), day(6))).toBe(true);
    expect(canTransition('memorial', 'active', day(0), day(7))).toBe(false);
    expect(canTransition('memorial', 'active', null, day(1))).toBe(false);
  });

  it('transferred는 종결 상태 — 어떤 전이도 불가', () => {
    expect(canTransition('transferred', 'active', day(0))).toBe(false);
    expect(canTransition('transferred', 'memorial', day(0))).toBe(false);
  });

  it('동일 상태 전이는 무의미', () => {
    expect(canTransition('active', 'active', null)).toBe(false);
  });
});

describe('추모 후 자동 제안 억제 (PRD 9.1)', () => {
  it('memorial 상태에서는 자동 제안 영구 불가', () => {
    expect(suggestionsAllowed('memorial', day(0), day(100))).toBe(false);
  });

  it('opt-in 회고 제안은 30일 경과 후에만 가능', () => {
    expect(memorialOptInAvailable('memorial', day(0), day(29))).toBe(false);
    expect(memorialOptInAvailable('memorial', day(0), day(30))).toBe(true);
    expect(memorialOptInAvailable('active', null, day(30))).toBe(false);
  });
});
