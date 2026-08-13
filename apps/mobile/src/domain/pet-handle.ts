// Domain: 펫 handle 규칙 (Design v2.0 §5.3, migration 0013)
// 이 파일은 어떤 외부 패키지도 import하지 않는다.

/** 서버(0013 check 제약)와 동일한 형식: 소문자·숫자·언더스코어·점, 3~30자 */
export const HANDLE_PATTERN = /^[a-z0-9_.]{3,30}$/;

export const isValidHandle = (handle: string): boolean => HANDLE_PATTERN.test(handle);

/**
 * 이름 기반 handle 제안. ascii 소문자·숫자만 남긴다 — 한글 이름처럼 남는 문자가
 * 없으면 빈 문자열을 반환하고, 호출자는 입력을 비워 둔다(서버가 자동 생성 — 0013).
 */
export function suggestHandle(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 30);
  return base.length >= 3 ? base : '';
}
