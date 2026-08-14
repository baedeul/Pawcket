// Presentation(컨텍스트): 활성 펫 — 소셜 행동(게시·팔로우·좋아요·댓글·챌린지)의 표시 주체
// (Design v2.0 §5.2, PRD v2.0 §7.6)
//
// 규칙: 서비스 계층은 petId를 명시 인자로 받는다 — 이 컨텍스트를 직접 참조하지 않는다
// (vitest 테스트 용이성·Result 규약 유지). 화면이 여기서 꺼내 전달한다.
//
// persist는 expo-sqlite KV(auth-storage)를 재사용한다 — AsyncStorage를 새로 추가하면
// 네이티브 의존성이 늘어 기존 dev-client 빌드가 깨진다 (auth-storage.ts 서두 참조).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

import { authStorage } from '@/lib/auth-storage';
import { setAnalyticsPetId, track } from '@/services/analytics';

const STORAGE_KEY = 'pawcket-active-pet-id';

interface ActivePetContextValue {
  /** null = 아직 미선택(펫 없음 포함). 화면은 소셜 행동 전에 null 가드를 한다. */
  activePetId: string | null;
  /** 저장 완료를 기다리지 않는다 — UI는 즉시 전환 */
  setActivePetId: (petId: string | null) => void;
  /** persist 로드 전 false — 이 동안 화면은 첫 펫 fallback을 쓰지 않는다 */
  hydrated: boolean;
}

const ActivePetContext = createContext<ActivePetContextValue | null>(null);

export function ActivePetProvider({ children }: { children: ReactNode }) {
  const [activePetId, setActivePetIdState] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let mounted = true;
    authStorage
      .getItem(STORAGE_KEY)
      .then((stored) => {
        if (mounted && stored) {
          setActivePetIdState(stored);
          setAnalyticsPetId(stored); // 복원 세션도 공통 속성 pet_id를 갖는다 (Design §10)
        }
      })
      .catch(() => {
        // KV를 못 읽어도 앱은 동작한다 — 첫 펫으로 fallback (화면 계층)
      })
      .finally(() => {
        if (mounted) setHydrated(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const setActivePetId = useCallback((petId: string | null) => {
    setActivePetIdState(petId);
    setAnalyticsPetId(petId);
    if (petId) {
      track('active_pet_switched');
      void authStorage.setItem(STORAGE_KEY, petId).catch(() => {});
    } else {
      void authStorage.removeItem(STORAGE_KEY).catch(() => {});
    }
  }, []);

  return (
    <ActivePetContext.Provider value={{ activePetId, setActivePetId, hydrated }}>
      {children}
    </ActivePetContext.Provider>
  );
}

export function useActivePet(): ActivePetContextValue {
  const value = useContext(ActivePetContext);
  if (!value) {
    throw new Error('useActivePet은 ActivePetProvider 안에서만 사용할 수 있습니다');
  }
  return value;
}
