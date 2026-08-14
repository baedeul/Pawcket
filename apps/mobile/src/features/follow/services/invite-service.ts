// Application: 친구 초대 게임화 (FR-28, migration 0024)
// 링크 형태는 /@{handle} universal link 재사용 — og-card가 프로필 OG를 렌더하고,
// 앱이 열리면 쿼리의 invite 코드를 클레임한다 (App.tsx PendingInviteClaimer).
import { supabase } from '@/lib/supabase';
import { codeFromRpcHint, err, ok, type Result } from '@/domain/result';
import { reported } from '@/services/error-reporter';
import { track } from '@/services/analytics';

const LINK_BASE = 'https://pawcketapp.com';

export const inviteService = {
  /** 활성 펫의 초대 링크 생성 — 펫당 코드 1개 재사용 (서버 멱등) */
  async createInviteLink(petId: string, handle: string): Promise<Result<string>> {
    const { data, error } = await supabase.rpc('create_pet_invite', { p_pet_id: petId });
    if (error) {
      const code = codeFromRpcHint(error.hint ?? undefined);
      return reported(err(code, error.message, { cause: error }));
    }
    track('invite_shared');
    return ok(`${LINK_BASE}/@${handle}?invite=${data as string}`);
  },

  /** 초대 코드 클레임 — 상호 팔로우는 서버(definer RPC)가 생성한다 */
  async claimInvite(code: string, petId: string): Promise<Result<void>> {
    const { error } = await supabase.rpc('claim_pet_invite', {
      p_code: code,
      p_pet_id: petId,
    });
    if (error) {
      const mapped = codeFromRpcHint(error.hint ?? undefined);
      return reported(err(mapped, error.message, { cause: error }));
    }
    track('invite_claimed');
    return ok(undefined);
  },
};
