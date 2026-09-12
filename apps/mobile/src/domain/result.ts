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
  /** 펫 handle 중복·형식 위반 (migration 0013 create_pet v2) */
  | 'HANDLE_TAKEN'
  /** 챌린지 기간 외 참가 시도 (migration 0017 join_challenge) */
  | 'CHALLENGE_CLOSED'
  /** 영상 검증 실패 — 크기·길이·위치 메타 잔존 (video-ingest EF) */
  | 'VIDEO_REJECTED'
  /** 초대 코드 미존재·만료 (migration 0024 claim_pet_invite) */
  | 'INVITE_INVALID'
  /** 자기 초대(같은 보호자 파밍 포함) 클레임 시도 (migration 0024) */
  | 'INVITE_SELF'
  /** 주변 후보를 검토하지 않은 길동물 등록 시도 (migration 0026 — 중복 프로필 방지) */
  | 'DUPLICATE_REVIEW_REQUIRED'
  /** 종결(구조·입양·사망)·병합된 길동물에 기록 시도 (migration 0026) */
  | 'ANIMAL_NOT_ACTIVE'
  /** 신고 킬스위치로 정지된 길동물 (migration 0026) */
  | 'ANIMAL_SUSPENDED'
  /** 해당 길동물의 Contributor가 아님 (migration 0026) */
  | 'NOT_CONTRIBUTOR'
  /** 제안자 본인이 자기 수정 제안을 승인 시도 (migration 0027 Wiki) */
  | 'SELF_APPROVE_FORBIDDEN'
  /** profiles.timezone이 IANA 이름이 아님 (migration 0039 트리거) */
  | 'INVALID_TIMEZONE'
  /** 같은 필드에 이미 pending 제안이 있거나 이미 처리된 제안 (migration 0027) */
  | 'EDIT_CONFLICT'
  /** 클라이언트 사전 검증 실패(길이·형식) — 서버 제약과 같은 규칙의 친절한 선반영 */
  | 'INVALID_INPUT'
  | 'NETWORK'
  /** 사용자가 시스템 시트를 닫은 경우 — 오류가 아니므로 화면은 조용히 넘긴다 */
  | 'CANCELED'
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
  'CANCELED',
  'HANDLE_TAKEN',
  'CHALLENGE_CLOSED',
  'VIDEO_REJECTED',
  'INVITE_INVALID',
  'INVITE_SELF',
  'DUPLICATE_REVIEW_REQUIRED',
  'ANIMAL_NOT_ACTIVE',
  'ANIMAL_SUSPENDED',
  'EDIT_CONFLICT',
  'INVALID_INPUT',
]);

const isUserFacing = (code: AppErrorCode): boolean => USER_FACING.has(code);

/**
 * 서버(RPC hint / Edge Function 응답 본문)가 보낼 수 있는 코드.
 * NETWORK·UNKNOWN은 클라이언트가 자체 판단하므로 제외한다.
 */
const SERVER_CODES: readonly AppErrorCode[] = [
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
  'HANDLE_TAKEN',
  'CHALLENGE_CLOSED',
  'VIDEO_REJECTED',
  'INVITE_INVALID',
  'INVITE_SELF',
  'DUPLICATE_REVIEW_REQUIRED',
  'ANIMAL_NOT_ACTIVE',
  'ANIMAL_SUSPENDED',
  'NOT_CONTRIBUTOR',
  'SELF_APPROVE_FORBIDDEN',
  'EDIT_CONFLICT',
  'INVALID_TIMEZONE',
];

const asServerCode = (value: unknown): AppErrorCode =>
  typeof value === 'string' && (SERVER_CODES as string[]).includes(value)
    ? (value as AppErrorCode)
    : 'UNKNOWN';

/** Supabase RPC의 raise exception hint → AppErrorCode 매핑 (Design §4 에러 규약) */
export function codeFromRpcHint(hint: string | undefined): AppErrorCode {
  return asServerCode(hint);
}

/**
 * Edge Function 응답 본문 `{ error: { code, message } }` → AppErrorCode 매핑.
 * RPC hint와 달리 EF는 HTTP 상태 + JSON 본문으로 코드를 전달하므로 별도 경로가 필요하다.
 * (Design §6.1 — 계정 삭제 재인증 AUTH_REVERIFY가 이 경로로 온다)
 */
export function codeFromErrorBody(body: unknown): AppErrorCode {
  if (typeof body !== 'object' || body === null) return 'UNKNOWN';
  const envelope = (body as { error?: unknown }).error;
  if (typeof envelope !== 'object' || envelope === null) return 'UNKNOWN';
  return asServerCode((envelope as { code?: unknown }).code);
}

/** Edge Function 응답 본문에 담긴 사용자용 메시지 (없으면 undefined) */
export function messageFromErrorBody(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const envelope = (body as { error?: unknown }).error;
  if (typeof envelope !== 'object' || envelope === null) return undefined;
  const message = (envelope as { message?: unknown }).message;
  return typeof message === 'string' ? message : undefined;
}
