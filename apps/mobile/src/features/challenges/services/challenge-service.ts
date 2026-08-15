// Application: 챌린지 서비스 (Design v2.0 §4, migration 0017)
// V1 챌린지는 운영 시드 전용 — 클라이언트는 조회·참가만. 인증은 챌린지 태그 게시물.
import { supabase } from '@/lib/supabase';
import { codeFromRpcHint, err, ok, type Result } from '@/domain/result';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';

export interface Challenge {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  status: 'active' | 'ended';
  join_xp: number;
  complete_xp: number;
  badge_code: string | null;
  /** PostgREST count 임베딩 — 참가 동물 수 */
  challenge_participants: { count: number }[];
}

export const challengeService = {
  /** 진행 중 챌린지 (홈 캐러셀·발견 탭) — 참가 수 포함 */
  async listActive(): Promise<Result<Challenge[]>> {
    const { data, error } = await supabase
      .from('challenges')
      .select('*, challenge_participants(count)')
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(10);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as unknown as Challenge[]);
  },

  /** 내 펫이 참가 중인 챌린지 id 집합 (버튼 상태용) */
  async myParticipations(petId: string): Promise<Result<Set<string>>> {
    const { data, error } = await supabase
      .from('challenge_participants')
      .select('challenge_id')
      .eq('pet_id', petId);
    if (error) return reported(err('NETWORK', error.message));
    return ok(new Set((data ?? []).map((p) => p.challenge_id)));
  },

  /** 참가 — 멱등(재참가 흡수), 기간 외는 CHALLENGE_CLOSED (Design §6.1) */
  async join(challengeId: string, petId: string, slug?: string): Promise<Result<void>> {
    const { error } = await supabase.rpc('join_challenge', {
      p_challenge_id: challengeId,
      p_pet_id: petId,
    });
    if (error) {
      const code = codeFromRpcHint(error.hint ?? undefined);
      if (code === 'CHALLENGE_CLOSED') {
        return err(code, '종료된 챌린지예요. 다음 챌린지에서 만나요!');
      }
      return reported(err(code, error.message));
    }
    track('challenge_joined', { challenge_slug: slug ?? null });
    return ok(undefined);
  },
};
