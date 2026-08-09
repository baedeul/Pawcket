import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();

// lib/supabase는 import 시점에 환경변수를 요구하고 lib/sentry는 네이티브 모듈을 끌어온다.
// 둘 다 테스트에서 대체한다.
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getUser: () => getUser() } } }));
vi.mock('@/lib/sentry', () => ({ captureAppError: vi.fn() }));

const { currentUserId } = await import('../session');

const UID = '11111111-2222-3333-4444-555555555555';

describe('currentUserId', () => {
  beforeEach(() => getUser.mockReset());

  it('세션이 있으면 사용자 id를 돌려준다', async () => {
    getUser.mockResolvedValue({ data: { user: { id: UID } }, error: null });
    const result = await currentUserId();
    expect(result).toEqual({ ok: true, value: UID });
  });

  // 이것이 v0.4에서 발견된 크래시의 실체다. getUser()는 세션이 없어도 거부하지 않고
  // user: null로 resolve하므로, 호출부의 `user.user!.id`가 TypeError를 던졌다.
  it('세션이 없으면 던지지 않고 AUTH_REVERIFY를 돌려준다', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const result = await currentUserId();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('AUTH_REVERIFY');
    expect(result.error.report).toBe(false); // 사용자 실수 — Sentry를 오염시키지 않는다
  });

  it('401은 세션 만료로 본다', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { status: 401, message: 'expired' } });
    const result = await currentUserId();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('AUTH_REVERIFY');
  });

  // 비행기 모드에서 "다시 로그인하라"고 하지 않기 위해 나눈다.
  it('연결 실패는 NETWORK으로 구분한다', async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: { status: 0, message: 'Network request failed' },
    });
    const result = await currentUserId();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('NETWORK');
  });
});
