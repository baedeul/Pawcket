// Domain: 달력 날짜 직렬화
//
// `toISOString().slice(0, 10)`은 UTC로 바꾼 뒤 자르므로 KST 자정에 고른 생년월일이
// 전날로 저장됐다 (외부 점검 #16). 날짜만 뜻하는 값은 로컬 달력 필드로 직렬화한다.

/** 로컬 달력 기준 'YYYY-MM-DD' */
export function toLocalISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
