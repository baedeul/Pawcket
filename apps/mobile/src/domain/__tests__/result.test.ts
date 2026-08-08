import { describe, expect, it } from 'vitest';
import { codeFromRpcHint, err, ok } from '../result';

describe('codeFromRpcHint — RPC hint → AppErrorCode 매핑 (Design §4 에러 규약)', () => {
  it.each([
    'AGE_RESTRICTED',
    'GUARDIAN_LIMIT',
    'RATE_LIMITED',
    'INVALID_TRANSITION',
    'CONSENT_REQUIRED',
    'AUTH_REVERIFY',
    'FORBIDDEN',
    'NOT_FOUND',
  ] as const)('알려진 hint %s는 그대로 매핑', (hint) => {
    expect(codeFromRpcHint(hint)).toBe(hint);
  });

  it('미지 hint·undefined는 UNKNOWN', () => {
    expect(codeFromRpcHint('SOMETHING_ELSE')).toBe('UNKNOWN');
    expect(codeFromRpcHint(undefined)).toBe('UNKNOWN');
    expect(codeFromRpcHint('')).toBe('UNKNOWN');
  });
});

describe('err() — report 플래그 자동 판정 (Design §6.2)', () => {
  it('사용자 대면 코드는 기본 report=false', () => {
    for (const code of ['AGE_RESTRICTED', 'RATE_LIMITED', 'NETWORK'] as const) {
      const result = err(code, 'msg');
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.report).toBe(false);
    }
  });

  it('개발 오류 코드는 기본 report=true', () => {
    for (const code of ['INVALID_TRANSITION', 'UNKNOWN', 'FORBIDDEN'] as const) {
      const result = err(code, 'msg');
      if (!result.ok) expect(result.error.report).toBe(true);
    }
  });

  it('명시 report 옵션이 기본값을 이긴다', () => {
    const result = err('NETWORK', 'msg', { report: true });
    if (!result.ok) expect(result.error.report).toBe(true);
  });

  it('ok()는 값을 그대로 감싼다', () => {
    expect(ok(42)).toEqual({ ok: true, value: 42 });
  });
});
