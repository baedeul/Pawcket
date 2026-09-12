// hasProfile — 본인 행만 조회하고, 오류는 "미가입"이 아니라 null(미확정)로 돌려준다 (#14/#15)
import { beforeEach, describe, expect, it, vi } from 'vitest';

const maybeSingle = vi.fn();
const eq = vi.fn(() => ({ maybeSingle }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn((_table: string) => ({ select }));
const captureAppError = vi.fn();

vi.mock('@/lib/supabase', () => ({ supabase: { from: (table: string) => from(table), auth: {} } }));
vi.mock('@/lib/sentry', () => ({ captureAppError: (...a: unknown[]) => captureAppError(...a) }));
vi.mock('@/services/analytics', () => ({ track: vi.fn(), identify: vi.fn() }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-apple-authentication', () => ({}));
vi.mock('@react-native-seoul/kakao-login', () => ({}));
vi.mock('@react-native-google-signin/google-signin', () => ({ GoogleSignin: {}, statusCodes: {} }));

async function load() {
  vi.resetModules();
  return (await import('../auth-service')).authService;
}

describe('authService.hasProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('본인 user_id로 필터해 조회한다 — 공동 보호자 행이 섞여 2행 오류가 나지 않게', async () => {
    maybeSingle.mockResolvedValue({ data: { user_id: 'u1' }, error: null });
    const auth = await load();
    await expect(auth.hasProfile('u1')).resolves.toBe(true);
    expect(from).toHaveBeenCalledWith('profiles');
    expect(eq).toHaveBeenCalledWith('user_id', 'u1');
  });

  it('행이 없으면 false (진짜 미가입)', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const auth = await load();
    await expect(auth.hasProfile('u1')).resolves.toBe(false);
  });

  it('조회 오류는 null — false로 접으면 기존 회원이 가입 화면으로 튕긴다', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: 'network down' } });
    const auth = await load();
    await expect(auth.hasProfile('u1')).resolves.toBeNull();
    expect(captureAppError).toHaveBeenCalled();
  });
});
