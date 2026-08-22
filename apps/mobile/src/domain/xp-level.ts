// Domain: XP ↔ 레벨 — 서버 level_for_xp(0016)와 같은 식. 프로필 XP 카드가 "다음 레벨까지"를 그린다.
//   level = max(1, floor((1 + sqrt(1 + xp/12.5)) / 2))
// 역함수: 레벨 L에 필요한 최소 XP = ((2L-1)^2 - 1) * 12.5  → L2=100, L3=300, L4=600 …

export function levelForXp(xp: number): number {
  return Math.max(1, Math.floor((1 + Math.sqrt(1 + Math.max(xp, 0) / 12.5)) / 2));
}

export function xpForLevel(level: number): number {
  return ((2 * level - 1) ** 2 - 1) * 12.5;
}

/** 현재 레벨 구간 안에서의 진행률(0~1)과 다음 레벨 임계치 */
export function levelProgress(xp: number): { level: number; next: number; ratio: number } {
  const level = levelForXp(xp);
  const floor = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const ratio = Math.min(1, Math.max(0, (xp - floor) / (next - floor)));
  return { level, next, ratio };
}
