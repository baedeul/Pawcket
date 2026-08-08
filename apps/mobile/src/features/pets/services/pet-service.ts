// Application: 반려동물·수명주기·가족 공유 서비스 (Design §3.3·§4, PRD 9.1·19.1)
// 생성은 create_pet RPC(원자적 owner 등록 + 기본 루틴 시드 — migration 0005)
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
}

export interface GuardianProfile {
  user_id: string;
  display_name: string;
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

  /** 마리 수 제한 없음 (PRD 19.1). owner 등록·기본 루틴 시드는 RPC가 원자 처리. */
  async createPet(input: {
    name: string;
    species: 'dog' | 'cat';
    birthdate: string | null;
    weight_kg: number | null;
    neutered: boolean | null;
  }): Promise<Result<Pet>> {
    const { data, error } = await supabase.rpc('create_pet', {
      p_name: input.name,
      p_species: input.species,
      p_birthdate: input.birthdate,
      p_weight_kg: input.weight_kg,
      p_neutered: input.neutered,
    });
    if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
    track('pet_created', { species: input.species });
    return ok(data as Pet);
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
