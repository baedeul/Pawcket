// Domain: 길동물까지의 거리 표시 (PRD v2.1 §12.1)
//
// 서버는 셀 중심 사이 거리를 100m 단위로 뭉개서 준다. 그래서 내가 그 아이와 같은 셀에
// 있으면 0이 온다 — 그대로 찍으면 "약 0m 근처"라는 문장이 나온다. 거리를 흐리게
// 보여주는 화면에서 0은 거꾸로 "바로 여기"라고 읽힌다.
//
// 셀보다 촘촘한 이야기는 애초에 할 수 없다는 것이 이 제품의 약속이므로, 그 아래는
// 숫자를 버리고 "이 근처"라고만 말한다.

/** 셀 안이면 숫자를 말하지 않는다 (서버가 100m 단위로 뭉갠 값이 0으로 오는 구간) */
export function formatApproxDistance(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters) || meters < 100) return '이 근처';
  return `약 ${Math.round(meters)}m 근처`;
}

/** 등록 전 후보 비교 카드 — "근처"가 아니라 "거리"로 읽히는 자리 */
export function formatCandidateDistance(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters) || meters < 100) return '아주 가까움';
  return `약 ${Math.round(meters)}m 거리`;
}
