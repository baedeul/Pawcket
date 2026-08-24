// Domain: 상대 시각 표기 — 알림함 행의 "n분 전" (외부 의존 없는 순수 함수, vitest 대상)
//
// 규칙: <60초 '방금 전' → <60분 'N분 전' → <24시간 'N시간 전' → <7일 'N일 전'
//       → 같은 해 'M월 D일' → 그 외 'YYYY년 M월 D일'. 시계 편차(미래 시각)는 '방금 전'.
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const deltaMs = now.getTime() - then.getTime();
  if (Number.isNaN(deltaMs)) return '';
  if (deltaMs < 60_000) return '방금 전'; // 음수(미래)도 여기로
  const minutes = Math.floor(deltaMs / 60_000);
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일 전`;
  if (then.getFullYear() === now.getFullYear()) {
    return `${then.getMonth() + 1}월 ${then.getDate()}일`;
  }
  return `${then.getFullYear()}년 ${then.getMonth() + 1}월 ${then.getDate()}일`;
}
