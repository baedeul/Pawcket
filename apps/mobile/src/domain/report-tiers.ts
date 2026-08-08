// Domain: 신고 사유 → 티어·SLA 매핑 (Design §3.2, PRD 17.1)
// SQL의 report_tier_for()(migration 0003)와 반드시 일치해야 한다 — 변경 시 양쪽 동시 수정.

export type ReportTier = 'T1' | 'T2' | 'T3';

export type ReportReason =
  | 'abuse_ongoing' // 학대 진행 중
  | 'location_exposed' // 길동물 위치 노출
  | 'poison_trap' // 독극물·포획 유도
  | 'abuse_content' // 학대 콘텐츠
  | 'fake_medical' // 허위 의료 정보
  | 'doxxing' // 신상 공개
  | 'harassment' // 혐오·괴롭힘
  | 'prohibited_other' // 기타 금지 콘텐츠
  | 'spam'
  | 'other';

export const REPORT_TIER: Record<ReportReason, ReportTier> = {
  abuse_ongoing: 'T1',
  location_exposed: 'T1',
  poison_trap: 'T1',
  abuse_content: 'T2',
  fake_medical: 'T2',
  doxxing: 'T2',
  harassment: 'T2',
  prohibited_other: 'T2',
  spam: 'T3',
  other: 'T3',
};

export const TIER_SLA_HOURS: Record<ReportTier, number> = {
  T1: 1,
  T2: 24,
  T3: 72,
};

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  abuse_ongoing: '동물 학대가 진행 중이에요',
  location_exposed: '길동물의 위치가 노출됐어요',
  poison_trap: '독극물·포획을 유도해요',
  abuse_content: '학대 콘텐츠예요',
  fake_medical: '허위 의료 정보예요',
  doxxing: '개인 신상이 공개됐어요',
  harassment: '혐오·괴롭힘이에요',
  prohibited_other: '기타 금지 콘텐츠예요',
  spam: '스팸이에요',
  other: '기타',
};
