// Application: 발견 서비스 — 펫 검색·추천 (Design v2.0 §4·§5.1, PRD v2.0 §7.4)
// 전부 pet_public_profiles 뷰 조회 — 돌봄 필드는 조회 경로에 없다.
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import type { PetPublicProfile } from '@/features/pets/services/pet-service';
import { reported } from '@/services/error-reporter';

const PAGE_SIZE = 20;

export const discoverService = {
  /** handle·이름·종 검색 (V1: ilike + 종 키워드 매핑 — 규모 커지면 검색 인덱스) */
  async searchPets(query: string): Promise<Result<PetPublicProfile[]>> {
    const term = query.trim();
    if (!term) return ok([]);

    // "강아지"·"고양이" 류 검색어는 종 필터로 해석한다 (Design v2.0 §5.1 발견 탭)
    const SPECIES_TERMS: Record<string, 'dog' | 'cat'> = {
      강아지: 'dog',
      개: 'dog',
      멍멍이: 'dog',
      dog: 'dog',
      고양이: 'cat',
      냥이: 'cat',
      cat: 'cat',
    };
    const species = SPECIES_TERMS[term.toLowerCase()];

    let request = supabase.from('pet_public_profiles').select('*').limit(PAGE_SIZE);
    if (species) {
      request = request.eq('species', species).order('follower_count', { ascending: false });
    } else {
      const escaped = term.replace(/[%_]/g, '\\$&');
      request = request.or(`handle.ilike.%${escaped}%,name.ilike.%${escaped}%`);
    }
    const { data, error } = await request;
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as PetPublicProfile[]);
  },

  /**
   * Founding Pets — founding_pet 배지 보유 펫 (Design v2.0 §5.1 발견 탭).
   * pet_badges는 공개 SELECT(0016)라 2단계 조회로 충분하다 (배지 보유 수가 작다).
   */
  async listFoundingPets(): Promise<Result<PetPublicProfile[]>> {
    const { data: badges, error: badgeError } = await supabase
      .from('pet_badges')
      .select('pet_id')
      .eq('badge_code', 'founding_pet')
      .limit(PAGE_SIZE);
    if (badgeError) return reported(err('NETWORK', badgeError.message, { cause: badgeError }));
    const ids = (badges ?? []).map((b) => b.pet_id as string);
    if (ids.length === 0) return ok([]);

    const { data, error } = await supabase
      .from('pet_public_profiles')
      .select('*')
      .in('id', ids)
      .eq('status', 'active')
      .order('follower_count', { ascending: false });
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
