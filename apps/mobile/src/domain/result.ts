// Domain: Result 패턴과 에러 코드 (Design §6)
// 이 파일은 어떤 외부 패키지도 import하지 않는다.

export type AppErrorCode =
  | 'AGE_RESTRICTED'
  | 'DUPLICATE_SLOT'
  | 'GUARDIAN_LIMIT'
  | 'RATE_LIMITED'
  | 'INVALID_TRANSITION'
  | 'MEDIA_REJECTED'
  | 'CONSENT_REQUIRED'
  | 'AUTH_REVERIFY'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'NETWORK'
  | 'UNKNOWN';

export interface AppError {
  code: AppErrorCode;
  message: string;
  /** true면 Sentry로 자동 보고 (사용자 실수·정보성 에러는 false) */
  report: boolean;
  cause?: unknown;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: AppError };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export const err = <T = never>(
  code: AppErrorCode,
  message: string,
  options?: { report?: boolean; cause?: unknown },
): Result<T> => ({
  ok: false,
  error: {
    code,
    message,
    report: options?.report ?? !isUserFacing(code),
    cause: options?.cause,
  },
});

const USER_FACING: ReadonlySet<AppErrorCode> = new Set([
  'AGE_RESTRICTED',
  'DUPLICATE_SLOT',
  'GUARDIAN_LIMIT',
  'RATE_LIMITED',
  'MEDIA_REJECTED',
  'CONSENT_REQUIRED',
  'AUTH_REVERIFY',
  'NETWORK',
]);

const isUserFacing = (code: AppErrorCode): boolean => USER_FACING.has(code);

/** Supabase RPC의 raise exception hint → AppErrorCode 매핑 (Design §4 에러 규약) */
export function codeFromRpcHint(hint: string | undefined): AppErrorCode {
  const known: AppErrorCode[] = [
    'AGE_RESTRICTED',
    'GUARDIAN_LIMIT',
    'RATE_LIMITED',
    'INVALID_TRANSITION',
    'CONSENT_REQUIRED',
    'AUTH_REVERIFY',
    'FORBIDDEN',
    'NOT_FOUND',
  ];
  return (known as string[]).includes(hint ?? '') ? (hint as AppErrorCode) : 'UNKNOWN';
}
