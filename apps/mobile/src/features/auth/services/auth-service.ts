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
import { identify, track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';

export interface ConsentInput {
  type: 'tos' | 'privacy' | 'location' | 'location_third_party' | 'media_ai_analysis' | 'marketing';
  granted: boolean;
  doc_version: string;
}

export const MIN_AGE_YEARS = 14;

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
  async hasProfile(): Promise<boolean> {
    const { data } = await supabase.from('profiles').select('user_id').maybeSingle();
    return data != null;
  },
  async signOut(): Promise<void> {
    await supabase.auth.signOut();
  },

  async signInWithEmailOtp(email: string): Promise<Result<void>> {
    const { error } = await supabase.auth.signInWithOtp({ email });
    if (error) return err('NETWORK', error.message, { cause: error });
    return ok(undefined);
  },

  async verifyEmailOtp(email: string, token: string): Promise<Result<void>> {
    const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    if (error) return err('AUTH_REVERIFY', error.message);
    return ok(undefined);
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
      return reported(err('UNKNOWN', error.message, { cause: error, report: true }));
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

  // TODO(게이트 1): Kakao·Google 네이티브 로그인 — @react-native-seoul/kakao-login(OIDC),
  // @react-native-google-signin/google-signin. 각 콘솔 키 발급 후 연동.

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
      p_birthdate: input.birthdate.toISOString().slice(0, 10),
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
      return reported(err(code, error.message, { cause: error }));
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
