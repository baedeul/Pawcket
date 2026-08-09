import { describe, expect, it } from 'vitest';
import { codeFromErrorBody, codeFromRpcHint, err, messageFromErrorBody, ok } from '../result';

describe('codeFromRpcHint — RPC hint → AppErrorCode 매핑 (Design §4 에러 규약)', () => {
  it.each([
    'AGE_RESTRICTED',
    'DUPLICATE_SLOT',
    'GUARDIAN_LIMIT',
    'RATE_LIMITED',
    'INVALID_TRANSITION',
    'MEDIA_REJECTED',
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

  it('클라이언트 전용 코드는 서버에서 오더라도 받지 않는다', () => {
    expect(codeFromRpcHint('NETWORK')).toBe('UNKNOWN');
    expect(codeFromRpcHint('UNKNOWN')).toBe('UNKNOWN');
    // CANCELED는 사용자가 시스템 시트를 닫은 것 — 서버가 보낼 수 있는 코드가 아니다
    expect(codeFromRpcHint('CANCELED')).toBe('UNKNOWN');
    expect(codeFromErrorBody({ error: { code: 'CANCELED' } })).toBe('UNKNOWN');
  });
});

describe('CANCELED — 사용자가 취소한 흐름 (Apple 로그인 시트 등)', () => {
  it('사용자 대면이므로 Sentry로 보고하지 않는다', () => {
    const result = err('CANCELED', '로그인을 취소했어요.');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('CANCELED');
      expect(result.error.report).toBe(false);
    }
  });
});

describe('codeFromErrorBody — EF 응답 본문 → AppErrorCode (Design §6.1)', () => {
  it('계정 삭제 재인증 응답을 AUTH_REVERIFY로 인식', () => {
    // account-delete EF가 401과 함께 보내는 실제 형태
    const body = { error: { code: 'AUTH_REVERIFY', message: 'recent sign-in required' } };
    expect(codeFromErrorBody(body)).toBe('AUTH_REVERIFY');
    expect(messageFromErrorBody(body)).toBe('recent sign-in required');
  });

  it('media-ingest 거부도 매핑', () => {
    expect(codeFromErrorBody({ error: { code: 'MEDIA_REJECTED' } })).toBe('MEDIA_REJECTED');
    expect(codeFromErrorBody({ error: { code: 'RATE_LIMITED' } })).toBe('RATE_LIMITED');
  });

  it('형식이 어긋나면 UNKNOWN', () => {
    expect(codeFromErrorBody(undefined)).toBe('UNKNOWN');
    expect(codeFromErrorBody(null)).toBe('UNKNOWN');
    expect(codeFromErrorBody('AUTH_REVERIFY')).toBe('UNKNOWN');
    expect(codeFromErrorBody({})).toBe('UNKNOWN');
    expect(codeFromErrorBody({ error: null })).toBe('UNKNOWN');
    expect(codeFromErrorBody({ error: { code: 'NOPE' } })).toBe('UNKNOWN');
    expect(codeFromErrorBody({ code: 'AUTH_REVERIFY' })).toBe('UNKNOWN');
  });

  it('메시지가 없거나 문자열이 아니면 undefined', () => {
    expect(messageFromErrorBody({ error: { code: 'NOT_FOUND' } })).toBeUndefined();
    expect(messageFromErrorBody({ error: { code: 'NOT_FOUND', message: 42 } })).toBeUndefined();
    expect(messageFromErrorBody(null)).toBeUndefined();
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
