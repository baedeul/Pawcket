// Domain: XP → 레벨 곡선 — 서버 level_for_xp(0016)와 반드시 일치 (변경 시 양쪽 동시 수정)
// 레벨 n 도달 누적 XP = 50·n·(n-1): Lv2=100, Lv5=1,000, Lv10=4,500
// 이 파일은 어떤 외부 패키지도 import하지 않는다.

export function levelForXp(xp: number): number {
  const clamped = Math.max(xp, 0);
  return Math.max(1, Math.floor((1 + Math.sqrt(1 + clamped / 12.5)) / 2));
}

/** 레벨 n 도달에 필요한 누적 XP (프로그레스 바용) */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}
