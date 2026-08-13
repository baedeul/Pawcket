// Application: 발견 서비스 — 펫 검색·추천 (Design v2.0 §4·§5.1, PRD v2.0 §7.4)
// 전부 pet_public_profiles 뷰 조회 — 돌봄 필드는 조회 경로에 없다.
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import type { PetPublicProfile } from '@/features/pets/services/pet-service';
import { reported } from '@/services/error-reporter';

const PAGE_SIZE = 20;

export const discoverService = {
  /** handle·이름 검색 (V1: ilike — 규모 커지면 검색 인덱스) */
  async searchPets(query: string): Promise<Result<PetPublicProfile[]>> {
    const term = query.trim();
    if (!term) return ok([]);
    const escaped = term.replace(/[%_]/g, '\\$&');
    const { data, error } = await supabase
      .from('pet_public_profiles')
      .select('*')
      .or(`handle.ilike.%${escaped}%,name.ilike.%${escaped}%`)
      .limit(PAGE_SIZE);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as PetPublicProfile[]);
  },

  /** 추천 펫 — 팔로워순 + 공식 계정, 내 펫 제외 (V1 단순 규칙) */
  async listRecommended(excludePetIds: string[]): Promise<Result<PetPublicProfile[]>> {
    let query = supabase
      .from('pet_public_profiles')
      .select('*')
      .eq('status', 'active')
      .order('is_official', { ascending: false })
      .order('follower_count', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);
    if (excludePetIds.length > 0) {
      query = query.not('id', 'in', `(${excludePetIds.join(',')})`);
    }
    const { data, error } = await query;
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as PetPublicProfile[]);
  },
};
