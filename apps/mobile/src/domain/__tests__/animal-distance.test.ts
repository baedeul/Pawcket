import { describe, expect, it } from 'vitest';

import { formatApproxDistance, formatCandidateDistance } from '../animal-distance';

describe('formatApproxDistance', () => {
  it('같은 셀(0m)이면 숫자를 말하지 않는다 — "약 0m 근처"는 거꾸로 위치를 알려준다', () => {
    expect(formatApproxDistance(0)).toBe('이 근처');
  });

  it('셀 한 칸(100m) 아래는 전부 뭉뚱그린다', () => {
    expect(formatApproxDistance(50)).toBe('이 근처');
    expect(formatApproxDistance(99)).toBe('이 근처');
  });

  it('100m부터는 서버가 준 값을 그대로 쓴다', () => {
    expect(formatApproxDistance(100)).toBe('약 100m 근처');
    expect(formatApproxDistance(300)).toBe('약 300m 근처');
  });

  it('값이 없으면 없는 대로 말한다 — NaN이 화면에 뜨지 않게', () => {
    expect(formatApproxDistance(null)).toBe('이 근처');
    expect(formatApproxDistance(undefined)).toBe('이 근처');
    expect(formatApproxDistance(Number.NaN)).toBe('이 근처');
  });
});

describe('formatCandidateDistance', () => {
  it('후보 비교 카드는 "거리"로 읽히는 자리라 문구가 다르다', () => {
    expect(formatCandidateDistance(0)).toBe('아주 가까움');
    expect(formatCandidateDistance(400)).toBe('약 400m 거리');
  });
});
