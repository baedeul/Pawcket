// Domain: 펫 handle 규칙 — 서버(0013 check 제약)와 형식 동기화 (Design v2.0 §5.3)
import { describe, expect, it } from 'vitest';

import { isValidHandle, suggestHandle } from '../pet-handle';

describe('isValidHandle', () => {
  it('소문자·숫자·언더스코어·점, 3~30자를 허용한다', () => {
    expect(isValidHandle('choco')).toBe(true);
    expect(isValidHandle('cho_co.2')).toBe(true);
    expect(isValidHandle('abc')).toBe(true);
    expect(isValidHandle('a'.repeat(30))).toBe(true);
  });

  it('대문자·공백·한글·길이 위반을 거부한다 — 서버 제약과 동일', () => {
    expect(isValidHandle('Choco')).toBe(false);
    expect(isValidHandle('cho co')).toBe(false);
    expect(isValidHandle('초코')).toBe(false);
    expect(isValidHandle('ab')).toBe(false);
    expect(isValidHandle('a'.repeat(31))).toBe(false);
    expect(isValidHandle('')).toBe(false);
  });
});

describe('suggestHandle', () => {
  it('영문 이름은 소문자 정규화로 제안한다', () => {
    expect(suggestHandle('Choco')).toBe('choco');
    expect(suggestHandle('Mr. Bogle')).toBe('mr.bogle');
  });

  it('한글 이름처럼 남는 문자가 3자 미만이면 빈 문자열 — 서버 자동 생성에 위임', () => {
    expect(suggestHandle('몽이')).toBe('');
    expect(suggestHandle('a1')).toBe('');
  });

  it('30자를 넘지 않는다', () => {
    expect(suggestHandle('x'.repeat(50)).length).toBeLessThanOrEqual(30);
  });
});
