// Application: 포인트 조회 서비스 (FR-09 — 원장은 RPC가 쓰고, 여기서는 읽기만)
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import { reported } from '@/services/error-reporter';

export interface PointTransaction {
  id: string;
  amount: number;
  reason: string;
  created_at: string;
}

export const pointService = {
  async summary(): Promise<Result<{ balance: number; recent: PointTransaction[] }>> {
    // 잔액은 전체 합산 RPC(0006) — 최근 목록만 limit (Act-2: 50건 합산 오표시 수정)
    const [balanceRes, listRes] = await Promise.all([
      supabase.rpc('point_balance'),
      supabase
        .from('point_transactions')
        .select('id, amount, reason, created_at')
        .order('created_at', { ascending: false })
        .limit(50),
    ]);
    if (balanceRes.error) {
      return reported(err('NETWORK', balanceRes.error.message, { cause: balanceRes.error }));
    }
    if (listRes.error) {
      return reported(err('NETWORK', listRes.error.message, { cause: listRes.error }));
    }
    return ok({
      balance: (balanceRes.data as number) ?? 0,
      recent: listRes.data as PointTransaction[],
    });
  },
};
