// Application: XP·레벨·배지·스트릭 조회 서비스 (Design v2.0 §4, migration 0016)
// 적립은 전부 서버(complete_routine·join_challenge 등)가 한다 — 이 서비스는 조회 + 배지 판정 호출만.
import { supabase } from '@/lib/supabase';
import { codeFromRpcHint, err, ok, type Result } from '@/domain/result';
import { reported } from '@/services/error-reporter';
import { track } from '@/services/analytics';

export interface PetLevel {
  xp: number;
  level: number;
}

export interface PetBadge {
  badge_code: string;
  granted_at: string;
  badges: { name: string; description: string } | null;
}

export const xpService = {
  /** XP 합계·레벨 (공개 — pet_level definer RPC) */
  async petLevel(petId: string): Promise<Result<PetLevel>> {
    const { data, error } = await supabase.rpc('pet_level', { p_pet_id: petId }).single();
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as PetLevel);
  },

  /** 연속 활동일 — 서버 계산 단일 소스 (클라 계산 금지, PRD §13.3) */
  async getStreak(petId: string): Promise<Result<number>> {
    const { data, error } = await supabase.rpc('get_streak', { p_pet_id: petId });
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as number);
  },

  async listBadges(petId: string): Promise<Result<PetBadge[]>> {
    const { data, error } = await supabase
      .from('pet_badges')
      .select('badge_code, granted_at, badges(name, description)')
      .eq('pet_id', petId)
      .order('granted_at', { ascending: false });
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as unknown as PetBadge[]);
  },

  /** 배지 판정·부여 (멱등) — 미션 완료·팔로우 등 관련 행동 후 호출. 신규 부여 코드 반환. */
  async claimBadges(petId: string): Promise<Result<string[]>> {
    const { data, error } = await supabase.rpc('claim_badges', { p_pet_id: petId });
    if (error) return err(codeFromRpcHint(error.hint ?? undefined), error.message);
    const granted = (data ?? []) as string[];
    for (const code of granted) track('badge_granted', { badge_code: code });
    return ok(granted);
  },
};
