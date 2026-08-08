import { describe, expect, it } from 'vitest';
import {
  REPORT_REASON_LABELS,
  REPORT_TIER,
  TIER_SLA_HOURS,
  type ReportReason,
} from '../report-tiers';

describe('report-tiers (PRD 17.1 — SQL report_tier_for와 일치해야 함)', () => {
  it('T1은 학대 진행·위치 노출·독극물 정확히 3종', () => {
    const t1 = Object.entries(REPORT_TIER)
      .filter(([, tier]) => tier === 'T1')
      .map(([reason]) => reason)
      .sort();
    expect(t1).toEqual(['abuse_ongoing', 'location_exposed', 'poison_trap']);
  });

  it('SLA: T1=1h, T2=24h, T3=72h', () => {
    expect(TIER_SLA_HOURS).toEqual({ T1: 1, T2: 24, T3: 72 });
  });

  it('모든 사유에 티어와 사용자 라벨이 존재한다', () => {
    const reasons = Object.keys(REPORT_TIER) as ReportReason[];
    for (const reason of reasons) {
      expect(REPORT_TIER[reason]).toMatch(/^T[123]$/);
      expect(REPORT_REASON_LABELS[reason]).toBeTruthy();
    }
  });
});
