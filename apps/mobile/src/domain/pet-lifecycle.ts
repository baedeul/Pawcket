// Domain: 반려동물 수명주기 상태 머신 (Design §3.3, PRD 9.1)
// DB 트리거(tg_pets_status_guard)와 규칙이 반드시 일치해야 한다.

export type PetStatus = 'active' | 'memorial' | 'transferred';

export const MEMORIAL_UNDO_WINDOW_DAYS = 7;
export const MEMORIAL_SUGGESTION_QUIET_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function canTransition(
  from: PetStatus,
  to: PetStatus,
  statusChangedAt: Date | null,
  now: Date = new Date(),
): boolean {
  if (from === to) return false;
  if (from === 'active') return to === 'memorial' || to === 'transferred';
  if (from === 'memorial' && to === 'active') {
    if (!statusChangedAt) return false;
    return now.getTime() - statusChangedAt.getTime() < MEMORIAL_UNDO_WINDOW_DAYS * DAY_MS;
  }
  return false; // transferred는 종결 상태
}

/** memorial 전환 후 30일간 모든 자동 제안 억제 (PRD 9.1) */
export function suggestionsAllowed(
  status: PetStatus,
  statusChangedAt: Date | null,
  _now: Date = new Date(),
): boolean {
  if (status === 'active') return true;
  if (status !== 'memorial' || !statusChangedAt) return false;
  // memorial: 30일 경과 후에도 opt-in 회고만 허용 — 자동 제안은 영구 불가
  return false;
}

/** 회고(추억) 릴스 opt-in 제안이 가능한 시점인지 (30일 경과 후) */
export function memorialOptInAvailable(
  status: PetStatus,
  statusChangedAt: Date | null,
  now: Date = new Date(),
): boolean {
  if (status !== 'memorial' || !statusChangedAt) return false;
  return now.getTime() - statusChangedAt.getTime() >= MEMORIAL_SUGGESTION_QUIET_DAYS * DAY_MS;
}
