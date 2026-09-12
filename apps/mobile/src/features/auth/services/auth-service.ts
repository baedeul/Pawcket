// Application: 인증·온보딩 서비스 (Design §4 signup_complete, PRD 5.3·8.3)
import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';

import { supabase } from '@/lib/supabase';
import {
  codeFromErrorBody,
  codeFromRpcHint,
  err,
  messageFromErrorBody,
  ok,
  type Result,
} from '@/domain/result';
import { toLocalISODate } from '@/domain/date';
import { identify, track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';

export interface ConsentInput {
  type: 'tos' | 'privacy' | 'location' | 'location_third_party' | 'media_ai_analysis' | 'marketing';
  granted: boolean;
  doc_version: string;
}

export const MIN_AGE_YEARS = 14;

// 소셜 로그인 키. app.config.ts가 같은 env로 네이티브 플러그인 포함 여부를 정하므로,
// 여기서의 가용성 판정과 빌드에 실제로 들어간 모듈이 항상 일치한다.
const KAKAO_APP_KEY = process.env.EXPO_PUBLIC_KAKAO_APP_KEY;
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

/** 클라이언트 선검증 — 최종 강제는 서버 RPC(signup_complete)가 담당 */
export function isOldEnough(birthdate: Date, now: Date = new Date()): boolean {
  const cutoff = new Date(now.getFullYear() - MIN_AGE_YEARS, now.getMonth(), now.getDate());
  return birthdate <= cutoff;
}

export const authService = {
  /** App 셸용 세션 헬퍼 — 화면·App이 supabase를 직접 만지지 않게 한다 (Design §9) */
  getSession() {
    return supabase.auth.getSession();
  },
  onAuthStateChange(callback: Parameters<typeof supabase.auth.onAuthStateChange>[0]) {
    return supabase.auth.onAuthStateChange(callback);
  },
  /**
   * 내 프로필 존재 여부. `null`은 "확인 실패"(네트워크·서버 오류)다 — 호출부는 이때
   * 가입 화면으로 보내지 말고 재시도해야 한다.
   *
   * user_id 필터가 없던 시절엔 profiles RLS가 공동 보호자 행까지 돌려줘 maybeSingle()이
   * "2행" 오류를 냈고, 그 오류를 false로 접어 기존 회원이 가입 화면으로 튕겼다
   * (외부 점검 #14/#15, 2026-09-12).
   */
  async hasProfile(userId: string): Promise<boolean | null> {
    const { data, error } = await supabase
      .from('profiles')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      reported(err('NETWORK', error.message, { cause: error, report: true }));
      return null;
    }
    return data != null;
  },
  async signOut(): Promise<void> {
    await supabase.auth.signOut();
  },

  async signInWithEmailOtp(email: string): Promise<Result<void>> {
    const { error } = await supabase.auth.signInWithOtp({ email });
    if (error) {
      // 서버 원문("Processing this request timed out" 등)은 사용자에게 노출하지 않는다.
      // 계정 유무도 드러내지 않는다 — 성공/실패 문구 모두 중립 (2026-08-24 결정).
      const friendly =
        error.status === 429
          ? '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.'
          : '지금 연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.';
      return err('NETWORK', friendly, { cause: error });
    }
    return ok(undefined);
  },

  async verifyEmailOtp(email: string, token: string): Promise<Result<void>> {
    const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    if (error) return err('AUTH_REVERIFY', '코드가 맞지 않거나 만료됐어요. 다시 확인해 주세요.', { cause: error });
    return ok(undefined);
  },

  /**
   * 핸들 형식·가용성·추천안 — 한 번의 RPC (migration 0034).
   * scope='profile'은 profiles 네임스페이스, 'pet'은 pets+community_animals 공유 네임스페이스.
   * 프로필 힌트가 check_handle(펫 전용)을 잘못 쓰던 갭의 교정이다.
   */
  async handleStatus(
    handle: string,
    scope: 'profile' | 'pet',
  ): Promise<Result<{ valid: boolean; available: boolean; suggestions: string[] }>> {
    const { data, error } = await supabase.rpc('handle_status', {
      p_handle: handle,
      p_scope: scope,
    });
    if (error) return err(codeFromRpcHint(error.hint ?? undefined), '확인하지 못했어요.', { cause: error });
    return ok(data as { valid: boolean; available: boolean; suggestions: string[] });
  },

  /** Apple 로그인 사용 가능 여부 — iOS 13+ 실기기·시뮬레이터에서만 true */
  async isAppleAuthAvailable(): Promise<boolean> {
    if (Platform.OS !== 'ios') return false;
    try {
      return await AppleAuthentication.isAvailableAsync();
    } catch {
      return false;
    }
  },

  /**
   * Sign in with Apple (FR-01, PRD 24.3 / Apple 5.1.1(v))
   *
   * identityToken으로 Supabase 세션을 만들고, authorizationCode는 별도 EF로 넘겨
   * refresh token을 저장한다. Apple은 code를 최초 1회만 주므로 이 시점을 놓치면
   * 계정 삭제 시 revoke할 토큰이 없어진다.
   */
  async signInWithApple(): Promise<Result<void>> {
    let credential: AppleAuthentication.AppleAuthenticationCredential;
    try {
      credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
    } catch (e) {
      // 사용자가 시트를 닫은 경우 — 실패가 아니므로 조용히 되돌린다
      if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') {
        return err('CANCELED', '로그인을 취소했어요.');
      }
      return reported(err('UNKNOWN', appleErrorMessage(e), { cause: e, report: true }));
    }

    if (!credential.identityToken) {
      return reported(err('UNKNOWN', 'Apple이 인증 토큰을 주지 않았어요.', { report: true }));
    }

    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
    });
    if (error) {
      return reported(
        err('UNKNOWN', 'Apple 로그인에 실패했어요. 다시 시도해 주세요.', { cause: error, report: true }),
      );
    }

    // 토큰 저장 실패가 로그인을 막지는 않는다 — 로그로 남기고 계속 (Design §6.2)
    if (credential.authorizationCode) {
      const { error: exchangeError } = await supabase.functions.invoke('apple-token-exchange', {
        body: { authorization_code: credential.authorizationCode },
      });
      if (exchangeError) {
        reported(
          err('UNKNOWN', 'apple refresh token 저장 실패', {
            cause: exchangeError,
            report: true,
          }),
        );
      }
    }
    return ok(undefined);
  },

  /**
   * Kakao 로그인 사용 가능 여부.
   *
   * env가 곧 가용성이다 — `EXPO_PUBLIC_KAKAO_APP_KEY`가 있어야 app.config.ts가 플러그인을
   * 넣고, 그래야 네이티브 모듈이 빌드에 들어간다. 키 없는 빌드에서 버튼을 노출하면
   * 눌렀을 때 모듈 로드에서 죽는다.
   */
  isKakaoAuthAvailable(): boolean {
    return Boolean(KAKAO_APP_KEY) && Platform.OS !== 'web';
  },

  /** Google 로그인 사용 가능 여부 — iOS는 iosClientId까지 있어야 configure가 성립한다 */
  isGoogleAuthAvailable(): boolean {
    if (Platform.OS === 'web') return false;
    if (!GOOGLE_WEB_CLIENT_ID) return false;
    return Platform.OS !== 'ios' || Boolean(GOOGLE_IOS_CLIENT_ID);
  },

  /**
   * 카카오 로그인 (FR-01)
   *
   * Kakao OIDC의 idToken으로 Supabase 세션을 만든다. Apple과 같은 signInWithIdToken 경로다.
   * idToken은 **Kakao 콘솔에서 OpenID Connect를 활성화해야만** 내려온다 — 비활성 상태면
   * SDK는 성공을 반환하면서 idToken만 빈 값이라, 이 경우를 따로 잡아 설정 문제로 안내한다.
   */
  async signInWithKakao(): Promise<Result<void>> {
    let idToken: string;
    try {
      const kakao = await import('@react-native-seoul/kakao-login');
      const token = await kakao.login();
      idToken = token.idToken;
    } catch (e) {
      if (isKakaoCancel(e)) return err('CANCELED', '로그인을 취소했어요.');
      return reported(
        err('UNKNOWN', '카카오 로그인에 실패했어요. 다시 시도해 주세요.', { cause: e, report: true }),
      );
    }

    if (!idToken) {
      return reported(
        err('UNKNOWN', '카카오 로그인 설정에 문제가 있어요. (OIDC_DISABLED)', { report: true }),
      );
    }

    const { error } = await supabase.auth.signInWithIdToken({ provider: 'kakao', token: idToken });
    if (error) {
      return reported(err('UNKNOWN', error.message, { cause: error, report: true }));
    }
    return ok(undefined);
  },

  /**
   * Google 로그인 (FR-01)
   *
   * iOS는 idToken의 aud가 iosClientId, Android는 webClientId다. Supabase Google provider의
   * "Authorized Client IDs"에 **둘 다** 넣어야 한 플랫폼만 되는 사태를 피한다.
   */
  async signInWithGoogle(): Promise<Result<void>> {
    let idToken: string | null;
    try {
      const { GoogleSignin } = await loadGoogle();
      GoogleSignin.configure({
        webClientId: GOOGLE_WEB_CLIENT_ID,
        ...(GOOGLE_IOS_CLIENT_ID ? { iosClientId: GOOGLE_IOS_CLIENT_ID } : {}),
      });
      // Android에서 Play 서비스가 없거나 낡으면 signIn이 불투명하게 실패한다. 선체크가 진단을 남긴다.
      if (Platform.OS === 'android') await GoogleSignin.hasPlayServices();

      const response = await GoogleSignin.signIn();
      // v13+는 취소를 throw가 아니라 반환값으로 준다 (Apple·Kakao와 다르다)
      if (response.type === 'cancelled') return err('CANCELED', '로그인을 취소했어요.');
      idToken = response.data.idToken;
    } catch (e) {
      if (isGoogleCancel(e)) return err('CANCELED', '로그인을 취소했어요.');
      return reported(err('UNKNOWN', googleErrorMessage(e), { cause: e, report: true }));
    }

    if (!idToken) {
      return reported(err('UNKNOWN', 'Google이 인증 토큰을 주지 않았어요.', { report: true }));
    }

    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
    if (error) {
      return reported(
        err('UNKNOWN', 'Google 로그인에 실패했어요. 다시 시도해 주세요.', { cause: error, report: true }),
      );
    }
    return ok(undefined);
  },

  async completeSignup(input: {
    birthdate: Date;
    handle: string;
    displayName: string;
    timezone: string;
    consents: ConsentInput[];
  }): Promise<Result<void>> {
    track('signup_started');
    if (!isOldEnough(input.birthdate)) {
      track('age_gate_blocked');
      return err('AGE_RESTRICTED', '만 14세 이상만 가입할 수 있어요.');
    }
    const { data, error } = await supabase.rpc('signup_complete', {
      p_birthdate: toLocalISODate(input.birthdate), // UTC 절단은 KST 자정을 전날로 만든다 (#16)
      p_handle: input.handle,
      p_display_name: input.displayName,
      p_timezone: input.timezone,
      p_consents: input.consents.map((c) => ({
        type: c.type,
        granted: c.granted,
        doc_version: c.doc_version,
      })),
    });
    if (error) {
      const code = codeFromRpcHint(error.hint ?? undefined);
      if (code === 'AGE_RESTRICTED') track('age_gate_blocked');
      // 원문(duplicate key…, RPC raise 원문)은 노출하지 않는다 — 코드별 안내 문구로 변환
      const friendly =
        code === 'HANDLE_TAKEN'
          ? '이미 사용 중인 아이디예요.'
          : code === 'AGE_RESTRICTED'
            ? '만 14세 이상만 가입할 수 있어요.'
            : code === 'CONSENT_REQUIRED'
              ? '필수 약관 동의가 필요해요.'
              : code === 'INVALID_TIMEZONE'
                ? '기기의 시간대 설정을 확인해 주세요.'
                : '가입을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.';
      return reported(err(code, friendly, { cause: error }));
    }
    for (const c of input.consents) {
      track('consent_decided', { type: c.type, granted: c.granted });
    }
    track('signup_completed');
    identify((data as { user_id: string }).user_id);
    return ok(undefined);
  },

  async deleteAccount(keepPosts: boolean): Promise<Result<void>> {
    track('account_delete_started');
    const { error } = await supabase.functions.invoke('account-delete', {
      body: { keep_posts: keepPosts },
    });
    if (error) {
      // functions.invoke는 비정상 응답을 FunctionsHttpError로 감싸고 본문을 context(Response)에 담는다.
      // 본문을 읽지 않으면 EF가 보낸 AUTH_REVERIFY가 UNKNOWN으로 뭉개져 재로그인 안내가 사라진다.
      const body = await readFunctionErrorBody(error);
      const code = codeFromErrorBody(body);
      if (code === 'AUTH_REVERIFY') {
        return err(
          code,
          messageFromErrorBody(body) ?? '보안을 위해 다시 로그인한 뒤 삭제해 주세요.',
        );
      }
      return reported(
        err(code, messageFromErrorBody(body) ?? error.message, { cause: error, report: true }),
      );
    }
    track('account_delete_completed');
    await supabase.auth.signOut();
    return ok(undefined);
  },
};

/**
 * Apple 인증 시트가 던진 오류를 사용자에게 보일 문구로.
 *
 * 코드를 문구 끝에 붙인다. Apple 시트는 실패 원인을 "가입이 완료되지 않음" 한 줄로만 보여주고,
 * 원문은 cause로 Sentry에 가는데 DSN이 빌드에 주입되지 않으면 통째로 유실된다.
 * 실기기에서 화면만 보고도 원인을 좁힐 수 있어야 진단이 가능하다.
 */
function appleErrorMessage(e: unknown): string {
  const code = (e as { code?: string }).code;
  const base =
    code === 'ERR_INVALID_RESPONSE' || code === 'ERR_INVALID_SCOPE'
      ? 'Apple 로그인 설정에 문제가 있어요.'
      : 'Apple 로그인에 실패했어요. 다시 시도해 주세요.';
  return code ? `${base} (${code})` : base;
}

/**
 * 카카오 SDK가 던진 오류가 "사용자 취소"인지.
 *
 * 취소를 코드로 구분할 수 없다 — 네이티브 모듈이 취소·네트워크 오류·설정 오류를 전부
 * `"RNKakaoLogins"` 하나로 reject하고, 구분되는 정보는 메시지뿐이다
 * (iOS `RNKakaoLogins.swift:163` `describe()` → `ClientFailed(Cancelled)`,
 * Android `RNKakaoLoginsModule.kt:56` → Kakao SDK의 `error.message`).
 * 그래서 메시지 매칭이다. 오탐 방향을 고르자면 **취소를 실패로 보는 쪽이 더 나쁘다** —
 * 그냥 뒤로 나온 사용자에게 실패 Alert이 뜬다. 반대는 조용히 원래 화면에 남을 뿐이다.
 */
function isKakaoCancel(e: unknown): boolean {
  const message = (e as { message?: string }).message;
  return typeof message === 'string' && /cancel/i.test(message);
}

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

/**
 * google-signin을 실행 시점에 로드하고 캐시한다.
 *
 * 최상위 import를 쓸 수 없다 — 이 패키지의 `errors/errorCodes.js`가 **모듈 평가 시점에**
 * `NativeModule.getConstants()`를 부른다. 네이티브 모듈이 없는 빌드(= 키 없이 만든 현재
 * dev-client)에서 auth-service를 import하는 순간 앱이 실행 즉시 죽는다.
 * 버튼을 눌렀을 때만 로드하면 실패가 아래 catch로 들어와 Result가 된다.
 */
let googleModule: GoogleModule | undefined;
async function loadGoogle(): Promise<GoogleModule> {
  googleModule ??= await import('@react-native-google-signin/google-signin');
  return googleModule;
}

/**
 * Google 취소 — 반환값(`type: 'cancelled'`) 외에 네이티브가 throw하는 경로도 막는다.
 *
 * 취소 코드는 네이티브 상수라 플랫폼마다 다르다(Android `12501`, iOS `-5`). 하드코딩하면
 * 한쪽에서 취소가 실패 Alert로 샌다. 그래서 로드된 모듈의 statusCodes를 그대로 쓴다 —
 * 모듈 로드 자체가 실패한 경우라면 애초에 취소가 아니므로 undefined 비교로 false가 맞다.
 */
function isGoogleCancel(e: unknown): boolean {
  const code = (e as { code?: string }).code;
  return code != null && code === googleModule?.statusCodes.SIGN_IN_CANCELLED;
}

/**
 * Google 로그인 실패를 사용자 문구로. Apple과 같은 이유로 코드를 문구에 붙인다 —
 * Sentry DSN이 빌드에 없으면 원문이 통째로 유실돼 화면이 유일한 진단 경로가 된다.
 */
function googleErrorMessage(e: unknown): string {
  const code = (e as { code?: string }).code;
  const base =
    code != null && code === googleModule?.statusCodes.PLAY_SERVICES_NOT_AVAILABLE
      ? 'Google Play 서비스를 사용할 수 없어요.'
      : 'Google 로그인에 실패했어요. 다시 시도해 주세요.';
  // 원시 코드(SIGN_IN_ERROR 등)는 사용자에게 붙이지 않는다 — cause로 Sentry가 갖는다
  return base;
}

/** FunctionsHttpError.context(Response)에서 JSON 본문을 꺼낸다. 실패하면 undefined. */
async function readFunctionErrorBody(error: unknown): Promise<unknown> {
  const context = (error as { context?: unknown }).context;
  const asResponse = context as { json?: () => Promise<unknown> } | undefined;
  if (typeof asResponse?.json !== 'function') return undefined;
  try {
    return await asResponse.json();
  } catch {
    return undefined;
  }
}
