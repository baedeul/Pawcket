// 소셜 로그인 — Kakao·Google 분기. Apple은 expo 모듈이 실기기 전용이라 여기서 다루지 않는다.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const signInWithIdToken = vi.fn();
const kakaoLogin = vi.fn();
const googleSignIn = vi.fn();
const googleConfigure = vi.fn();
const captureAppError = vi.fn();

// lib/supabase는 import 시점에 환경변수를 요구하고, 나머지는 전부 네이티브 모듈이다.
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { signInWithIdToken: (...a: unknown[]) => signInWithIdToken(...a) } },
}));
vi.mock('@/lib/sentry', () => ({ captureAppError: (...a: unknown[]) => captureAppError(...a) }));
vi.mock('@/services/analytics', () => ({ track: vi.fn(), identify: vi.fn() }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-apple-authentication', () => ({
  isAvailableAsync: vi.fn(),
  signInAsync: vi.fn(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
vi.mock('@react-native-seoul/kakao-login', () => ({ login: () => kakaoLogin() }));
vi.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: (...a: unknown[]) => googleConfigure(...a),
    signIn: () => googleSignIn(),
    hasPlayServices: vi.fn(),
  },
  // 실제 값은 네이티브 상수라 플랫폼마다 다르다. 여기서는 iOS 값을 흉내낸다.
  statusCodes: { SIGN_IN_CANCELLED: '-5', PLAY_SERVICES_NOT_AVAILABLE: '2' },
}));

/** 모듈 최상위에서 env를 읽으므로 import 전에 심어야 한다 */
async function loadService(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return (await import('../auth-service')).authService;
}

const CONFIGURED = {
  EXPO_PUBLIC_KAKAO_APP_KEY: 'kakao-native-key',
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '111-ios.apps.googleusercontent.com',
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '111-web.apps.googleusercontent.com',
};

describe('가용성 판정 — 빌드에 키가 들어갔는지가 곧 가용성', () => {
  beforeEach(() => vi.unstubAllEnvs());

  it('키가 있으면 둘 다 노출한다', async () => {
    const service = await loadService(CONFIGURED);
    expect(service.isKakaoAuthAvailable()).toBe(true);
    expect(service.isGoogleAuthAvailable()).toBe(true);
  });

  // 키 없는 빌드에는 네이티브 모듈 자체가 없다. 버튼을 노출하면 누르는 순간 죽는다.
  it('키가 없으면 둘 다 숨긴다', async () => {
    const service = await loadService({
      EXPO_PUBLIC_KAKAO_APP_KEY: undefined,
      EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: undefined,
      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: undefined,
    });
    expect(service.isKakaoAuthAvailable()).toBe(false);
    expect(service.isGoogleAuthAvailable()).toBe(false);
  });

  // iOS는 idToken의 aud가 iosClientId다. webClientId만으로 configure하면 로그인이
  // 성공한 뒤 Supabase가 aud 불일치로 거부한다 — 버튼 단계에서 막는 편이 낫다.
  it('iOS에서 iosClientId가 없으면 Google을 숨긴다', async () => {
    const service = await loadService({
      ...CONFIGURED,
      EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: undefined,
    });
    expect(service.isGoogleAuthAvailable()).toBe(false);
  });
});

describe('signInWithKakao', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    signInWithIdToken.mockReset().mockResolvedValue({ error: null });
    kakaoLogin.mockReset();
    captureAppError.mockReset();
  });

  it('idToken을 kakao provider로 넘긴다', async () => {
    kakaoLogin.mockResolvedValue({ idToken: 'kakao-id-token' });
    const service = await loadService(CONFIGURED);
    const result = await service.signInWithKakao();
    expect(result).toEqual({ ok: true, value: undefined });
    expect(signInWithIdToken).toHaveBeenCalledWith({
      provider: 'kakao',
      token: 'kakao-id-token',
    });
  });

  // 취소는 코드로 구분되지 않는다 — 네이티브가 전부 "RNKakaoLogins"로 reject하므로
  // 메시지 매칭이 유일한 단서다. 이 판정이 깨지면 그냥 뒤로 나온 사용자에게 실패 Alert이 뜬다.
  it('취소는 CANCELED이고 Sentry로 보내지 않는다', async () => {
    kakaoLogin.mockRejectedValue(
      Object.assign(new Error('ClientFailed(Cancelled): user cancelled'), {
        code: 'RNKakaoLogins',
      }),
    );
    const service = await loadService(CONFIGURED);
    const result = await service.signInWithKakao();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('CANCELED');
    expect(captureAppError).not.toHaveBeenCalled();
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });

  it('취소가 아닌 실패는 보고한다', async () => {
    kakaoLogin.mockRejectedValue(
      Object.assign(new Error('AuthFailed(Unknown): network down'), { code: 'RNKakaoLogins' }),
    );
    const service = await loadService(CONFIGURED);
    const result = await service.signInWithKakao();
    expect(result.ok).toBe(false);
    expect(captureAppError).toHaveBeenCalledOnce();
  });

  // Kakao 콘솔에서 OIDC를 켜지 않으면 SDK는 성공을 반환하면서 idToken만 비운다.
  // 이걸 잡지 않으면 Supabase가 빈 토큰으로 거부하고 원인이 화면에 남지 않는다.
  it('OIDC 미활성으로 idToken이 비면 설정 문제로 안내한다', async () => {
    kakaoLogin.mockResolvedValue({ idToken: '' });
    const service = await loadService(CONFIGURED);
    const result = await service.signInWithKakao();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toContain('OIDC_DISABLED');
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });
});

describe('signInWithGoogle', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    signInWithIdToken.mockReset().mockResolvedValue({ error: null });
    googleSignIn.mockReset();
    googleConfigure.mockReset();
    captureAppError.mockReset();
  });

  it('idToken을 google provider로 넘기고 두 클라이언트 ID로 configure한다', async () => {
    googleSignIn.mockResolvedValue({ type: 'success', data: { idToken: 'google-id-token' } });
    const service = await loadService(CONFIGURED);
    const result = await service.signInWithGoogle();
    expect(result).toEqual({ ok: true, value: undefined });
    expect(googleConfigure).toHaveBeenCalledWith({
      webClientId: CONFIGURED.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
      iosClientId: CONFIGURED.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    });
    expect(signInWithIdToken).toHaveBeenCalledWith({
      provider: 'google',
      token: 'google-id-token',
    });
  });

  // v13+는 취소를 throw가 아니라 반환값으로 준다. Apple·Kakao와 달라 catch로는 안 잡힌다.
  it('취소 반환값을 CANCELED로 옮긴다', async () => {
    googleSignIn.mockResolvedValue({ type: 'cancelled', data: null });
    const service = await loadService(CONFIGURED);
    const result = await service.signInWithGoogle();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('CANCELED');
    expect(captureAppError).not.toHaveBeenCalled();
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });

  // 구버전 네이티브가 throw로 취소를 알리는 경로. 코드는 플랫폼 상수라 하드코딩하면 샌다.
  it('throw로 오는 취소도 CANCELED로 본다', async () => {
    googleSignIn.mockRejectedValue(Object.assign(new Error('cancelled'), { code: '-5' }));
    const service = await loadService(CONFIGURED);
    const result = await service.signInWithGoogle();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('CANCELED');
    expect(captureAppError).not.toHaveBeenCalled();
  });

  it('실패 문구에 원시 코드를 붙이지 않는다 — 진단은 cause로 Sentry가 갖는다 (2026-08-24 결정)', async () => {
    googleSignIn.mockRejectedValue(Object.assign(new Error('no play services'), { code: '2' }));
    const service = await loadService(CONFIGURED);
    const result = await service.signInWithGoogle();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toBe('Google Play 서비스를 사용할 수 없어요.');
    expect(captureAppError).toHaveBeenCalledOnce();
  });

  it('idToken이 null이면 세션을 만들지 않는다', async () => {
    googleSignIn.mockResolvedValue({ type: 'success', data: { idToken: null } });
    const service = await loadService(CONFIGURED);
    const result = await service.signInWithGoogle();
    expect(result.ok).toBe(false);
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });
});
