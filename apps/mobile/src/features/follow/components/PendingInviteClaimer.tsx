// Application: 초대 링크 클레임 (FR-28) — 렌더 없는 리스너 컴포넌트.
// universal link(https://pawcketapp.com/@handle?invite=CODE)나 스킴(pawcket://...?invite=CODE)으로
// 들어온 코드를 저장해 두고, 세션·활성 펫이 준비되는 순간(가입 직후 포함) 클레임한다.
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';

import { inviteService } from '../services/invite-service';
import { useActivePet } from '@/features/pets/active-pet-context';
import { authStorage } from '@/lib/auth-storage';

const PENDING_KEY = 'pawcket.pending_invite';

function inviteCodeFromUrl(url: string | null): string | null {
  if (!url) return null;
  const match = /[?&]invite=([0-9a-f]{6,32})/i.exec(url);
  return match ? match[1]! : null;
}

export function PendingInviteClaimer({ signedIn }: { signedIn: boolean }) {
  const { activePetId, hydrated } = useActivePet();
  const [pending, setPending] = useState<string | null>(null);

  // 링크 수신 — 앱이 링크로 열렸거나(콜드), 실행 중 수신(웜) 모두
  useEffect(() => {
    authStorage.getItem(PENDING_KEY).then((stored) => {
      if (stored) setPending(stored);
    });
    Linking.getInitialURL().then((url) => {
      const code = inviteCodeFromUrl(url);
      if (code) {
        setPending(code);
        void authStorage.setItem(PENDING_KEY, code).catch(() => {});
      }
    });
    const sub = Linking.addEventListener('url', ({ url }) => {
      const code = inviteCodeFromUrl(url);
      if (code) {
        setPending(code);
        void authStorage.setItem(PENDING_KEY, code).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  // 클레임 — 세션 + 활성 펫이 준비되면 1회. 가입 완료 직후에도 이 경로로 이어진다.
  const transientRetries = useRef(0);
  useEffect(() => {
    if (!pending || !signedIn || !hydrated || !activePetId) return;
    const code = pending;
    setPending(null);
    void (async () => {
      const result = await inviteService.claimInvite(code, activePetId);
      // 저장 코드는 결말이 난 경우에만 지운다. 네트워크 등 일시 오류에도 지우면 초대가
      // 조용히 사라진다 (#28) — 보관해 두고 잠시 뒤 재시도, 남으면 다음 실행에서 이어진다.
      const settled =
        result.ok || result.error.code === 'INVITE_SELF' || result.error.code === 'INVITE_INVALID';
      if (settled) {
        await authStorage.removeItem(PENDING_KEY).catch(() => {});
      } else if (transientRetries.current < 3) {
        const delay = 5_000 * 2 ** transientRetries.current;
        transientRetries.current += 1;
        setTimeout(() => setPending(code), delay);
      }
      if (result.ok) {
        Alert.alert('🐾 친구가 되었어요!', '초대한 친구와 서로 팔로우 중이에요.');
      } else if (result.error.code === 'INVITE_SELF') {
        // 자기 초대는 조용히 무시 (링크 공유자가 직접 눌러본 경우)
      } else if (result.error.code === 'INVITE_INVALID') {
        Alert.alert('초대 링크가 유효하지 않아요', '링크를 다시 확인해 주세요.');
      }
    })();
  }, [pending, signedIn, hydrated, activePetId]);

  return null;
}
