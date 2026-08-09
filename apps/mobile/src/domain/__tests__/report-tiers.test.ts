import { describe, expect, it } from 'vitest';
import {
  REPORT_REASONS,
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

describe('REPORT_REASONS — UI 노출 목록 (사유 누락 재발 방지)', () => {
  it('정의된 사유를 하나도 빠뜨리지 않는다', () => {
    // 한때 UI가 4종만 노출해 T1인 location_exposed·poison_trap에 도달할 수 없었다.
    // 화면이 이 배열만 순회하므로, 여기서 누락되면 그 결함이 그대로 재현된다.
    expect([...REPORT_REASONS].sort()).toEqual(Object.keys(REPORT_TIER).sort());
  });

  it('중복이 없다', () => {
    expect(new Set(REPORT_REASONS).size).toBe(REPORT_REASONS.length);
  });

  it('급한 티어가 앞에 온다 (T1 → T2 → T3)', () => {
    const rank = { T1: 0, T2: 1, T3: 2 } as const;
    const order = REPORT_REASONS.map((r) => rank[REPORT_TIER[r]]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('T1 3종이 목록 맨 앞에 노출된다', () => {
    expect(REPORT_REASONS.slice(0, 3)).toEqual([
      'abuse_ongoing',
      'location_exposed',
      'poison_trap',
    ]);
  });
});
