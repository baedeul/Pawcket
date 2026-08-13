// Application: pet↔pet 팔로우 서비스 (Design v2.0 §3.2 0014, PRD v2.0 §7.5)
// 표시 주체는 pet, 행위자(actor_user_id)는 감사·책임 귀속 — RLS가 guardian을 강제한다.
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';
import { currentUserId } from '@/services/session';

export const followService = {
  /** followerPetId(내 활성 펫) 명의로 followeePetId를 팔로우 */
  async follow(followerPetId: string, followeePetId: string): Promise<Result<void>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { error } = await supabase.from('follows').insert({
      follower_pet_id: followerPetId,
      followee_pet_id: followeePetId,
      actor_user_id: uid.value,
    });
    if (error) {
      if (error.code === '23505') return ok(undefined); // 이미 팔로우 — 멱등 흡수
      return reported(err('NETWORK', error.message, { cause: error }));
    }
    track('follow_created');
    return ok(undefined);
  },

  async unfollow(followerPetId: string, followeePetId: string): Promise<Result<void>> {
    const { error } = await supabase
      .from('follows')
      .delete()
      .match({ follower_pet_id: followerPetId, followee_pet_id: followeePetId });
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    track('follow_removed');
    return ok(undefined);
  },

  async isFollowing(followerPetId: string, followeePetId: string): Promise<Result<boolean>> {
    const { data, error } = await supabase
      .from('follows')
      .select('follower_pet_id')
      .match({ follower_pet_id: followerPetId, followee_pet_id: followeePetId })
      .maybeSingle();
    if (error) return reported(err('NETWORK', error.message));
    return ok(data != null);
  },

  /** 내 펫이 팔로우 중인 펫 id 목록 (팔로잉 피드의 입력) */
  async listFollowing(followerPetId: string): Promise<Result<string[]>> {
    const { data, error } = await supabase
      .from('follows')
      .select('followee_pet_id')
      .eq('follower_pet_id', followerPetId);
    if (error) return reported(err('NETWORK', error.message));
    return ok((data ?? []).map((f) => f.followee_pet_id));
  },

  /** 친구 = 맞팔로우 (PRD v2.0 §7.5). 친구 수는 교집합 크기. */
  async listFriends(petId: string): Promise<Result<string[]>> {
    const [following, followers] = await Promise.all([
      supabase.from('follows').select('followee_pet_id').eq('follower_pet_id', petId),
      supabase.from('follows').select('follower_pet_id').eq('followee_pet_id', petId),
    ]);
    if (following.error) return reported(err('NETWORK', following.error.message));
    if (followers.error) return reported(err('NETWORK', followers.error.message));
    const followerSet = new Set((followers.data ?? []).map((f) => f.follower_pet_id));
    return ok(
      (following.data ?? [])
        .map((f) => f.followee_pet_id)
        .filter((id) => followerSet.has(id)),
    );
  },
};
