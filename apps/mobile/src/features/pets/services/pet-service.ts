// Application: 반려동물·수명주기·가족 공유 + SNS 프로필 서비스 (Design v2.0 §3.2·§4, PRD v2.0 §7.5)
// 생성은 create_pet RPC v2(원자적 owner 등록 + 기본 미션 시드 + handle — migration 0013)
import { supabase } from '@/lib/supabase';
import { canTransition, type PetStatus } from '@/domain/pet-lifecycle';
import { codeFromRpcHint, err, ok, type Result } from '@/domain/result';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';

export interface Pet {
  id: string;
  status: PetStatus;
  status_changed_at: string | null;
  name: string;
  species: 'dog' | 'cat';
  birthdate: string | null;
  weight_kg: number | null;
  neutered: boolean | null;
  // v2.0 SNS 프로필 (0013)
  handle: string;
  avatar_path: string | null;
  bio: string | null;
  breed: string | null;
  is_official: boolean;
  follower_count: number;
  following_count: number;
}

/** 공개 프로필 뷰 행 (pet_public_profiles — 돌봄 필드 없음) */
export interface PetPublicProfile {
  id: string;
  handle: string;
  name: string;
  species: 'dog' | 'cat';
  breed: string | null;
  birthdate: string | null;
  bio: string | null;
  avatar_path: string | null;
  status: PetStatus;
  is_official: boolean;
  follower_count: number;
  following_count: number;
  created_at: string;
}

export interface GuardianProfile {
  user_id: string;
  display_name: string;
}

interface UploadedMedia {
  storage_path: string;
  width: number | null;
  height: number | null;
}

export const petService = {
  async listMyPets(): Promise<Result<Pet[]>> {
    const { data, error } = await supabase
      .from('pets')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as Pet[]);
  },

  /** 마리 수 제한 없음 (PRD 19.1). owner 등록·미션 시드·handle 검증은 RPC가 원자 처리. */
  async createPet(input: {
    name: string;
    species: 'dog' | 'cat';
    birthdate: string | null;
    weight_kg: number | null;
    neutered: boolean | null;
    /** 미지정 시 서버가 자동 생성 (0013 — 프로필에서 변경 가능) */
    handle?: string | null;
    breed?: string | null;
    bio?: string | null;
    avatarPath?: string | null;
  }): Promise<Result<Pet>> {
    const { data, error } = await supabase.rpc('create_pet', {
      p_name: input.name,
      p_species: input.species,
      p_birthdate: input.birthdate,
      p_weight_kg: input.weight_kg,
      p_neutered: input.neutered,
      p_handle: input.handle ?? null,
      p_breed: input.breed ?? null,
      p_bio: input.bio ?? null,
      p_avatar_path: input.avatarPath ?? null,
    });
    if (error) {
      const code = codeFromRpcHint(error.hint ?? undefined);
      if (code === 'HANDLE_TAKEN') {
        return err(code, '이미 사용 중인 handle이에요. 다른 이름을 골라 주세요.');
      }
      return reported(err(code, error.message));
    }
    track('pet_created', { species: input.species });
    return ok(data as Pet);
  },

  /** 온보딩 handle 실시간 중복 검사 (0013 check_handle — rate limit 30/h) */
  async checkHandle(handle: string): Promise<Result<boolean>> {
    const { data, error } = await supabase.rpc('check_handle', { p_handle: handle });
    if (error) return err(codeFromRpcHint(error.hint ?? undefined), error.message);
    track('handle_check', { available: data as boolean });
    return ok(data as boolean);
  },

  /** 타인 펫 공개 프로필 — pet_public_profiles 뷰 (돌봄 필드 비노출) */
  /** 핸들로 공개 프로필 — universal link(`/@handle`)가 들어오는 유일한 통로 */
  async getPublicProfileByHandle(handle: string): Promise<Result<PetPublicProfile | null>> {
    const { data, error } = await supabase
      .from('pet_public_profiles')
      .select('*')
      .eq('handle', handle.toLowerCase())
      .maybeSingle();
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok((data as PetPublicProfile | null) ?? null);
  },

  async getPublicProfile(petId: string): Promise<Result<PetPublicProfile | null>> {
    const { data, error } = await supabase
      .from('pet_public_profiles')
      .select('*')
      .eq('id', petId)
      .maybeSingle();
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as PetPublicProfile | null);
  },

  /** 내 펫 프로필 편집 (handle·bio·breed·avatar — pets_update_guardian RLS) */
  async updateProfile(
    petId: string,
    patch: { handle?: string; bio?: string | null; breed?: string | null; avatarPath?: string | null },
  ): Promise<Result<void>> {
    const row: Record<string, unknown> = {};
    if (patch.handle !== undefined) row.handle = patch.handle;
    if (patch.bio !== undefined) row.bio = patch.bio;
    if (patch.breed !== undefined) row.breed = patch.breed;
    if (patch.avatarPath !== undefined) row.avatar_path = patch.avatarPath;
    const { error } = await supabase.from('pets').update(row).eq('id', petId);
    if (error) {
      // unique 위반은 hint가 없다(직접 UPDATE) — 23505를 HANDLE_TAKEN으로 매핑
      if (error.code === '23505') {
        return err('HANDLE_TAKEN', '이미 사용 중인 handle이에요.');
      }
      return reported(err('NETWORK', error.message, { cause: error }));
    }
    return ok(undefined);
  },

  /** 아바타 업로드 — media-ingest EF 경유 (EXIF 소거 보장 경로, feed-service와 동일 규약) */
  async uploadAvatar(uri: string): Promise<Result<string>> {
    let file: ArrayBuffer;
    try {
      file = await fetch(uri).then((r) => r.arrayBuffer());
    } catch (cause) {
      return err('MEDIA_REJECTED', '사진을 읽지 못했어요.', { cause });
    }
    const { data, error } = await supabase.functions.invoke('media-ingest', { body: file });
    if (error) return err('MEDIA_REJECTED', error.message);
    const media = (data as { data: UploadedMedia | null }).data;
    if (!media) return err('MEDIA_REJECTED', '사진 처리에 실패했어요.');
    return ok(media.storage_path);
  },

  /** 공동 보호자 표시 이름 ("OO님이 완료" — RLS profiles_select_coguardian) */
  async listGuardianProfiles(petId: string): Promise<Result<GuardianProfile[]>> {
    const { data: guardians, error } = await supabase
      .from('pet_guardians')
      .select('user_id')
      .eq('pet_id', petId);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    const ids = guardians.map((g) => g.user_id);
    const { data: profiles, error: profileError } = await supabase
      .from('profiles')
      .select('user_id, display_name')
      .in('user_id', ids);
    if (profileError) return reported(err('NETWORK', profileError.message));
    return ok(profiles as GuardianProfile[]);
  },

  /** 추모 전환 — 클라 선검증 + DB 가드 트리거가 최종 강제 (Design §4 확정 방식) */
  async setMemorial(pet: Pet): Promise<Result<void>> {
    if (!canTransition(pet.status, 'memorial', dateOrNull(pet.status_changed_at))) {
      return err('INVALID_TRANSITION', '전환할 수 없는 상태예요.');
    }
    const { error } = await supabase.from('pets').update({ status: 'memorial' }).eq('id', pet.id);
    if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
    track('pet_memorialized');
    return ok(undefined);
  },

  /** 추모 취소 — 7일 창 (도메인 규칙 + DB 트리거 이중 강제) */
  async undoMemorial(pet: Pet): Promise<Result<void>> {
    if (!canTransition(pet.status, 'active', dateOrNull(pet.status_changed_at))) {
      return err('INVALID_TRANSITION', '되돌리기 기간(7일)이 지났어요.');
    }
    const { error } = await supabase.from('pets').update({ status: 'active' }).eq('id', pet.id);
    if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
    return ok(undefined);
  },

  async inviteGuardian(petId: string): Promise<Result<{ code: string }>> {
    const { data, error } = await supabase.rpc('invite_guardian', { p_pet_id: petId });
    if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
    track('guardian_invited');
    return ok({ code: (data as { code: string }).code });
  },

  async acceptInvite(code: string): Promise<Result<void>> {
    const { error } = await supabase.rpc('accept_invite', { p_code: code.trim() });
    if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
    track('guardian_joined');
    return ok(undefined);
  },

  /** 보호자 권한 이관 — 수락된 공동 guardian에게만 (migration 0005 transfer_pet) */
  async transferPet(petId: string, toUserId: string): Promise<Result<void>> {
    const { error } = await supabase.rpc('transfer_pet', { p_pet_id: petId, p_to_user: toUserId });
    if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
    return ok(undefined);
  },
};

const dateOrNull = (value: string | null): Date | null => (value ? new Date(value) : null);
