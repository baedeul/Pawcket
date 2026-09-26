// Presentation: 앱 루트 — 폰트·Sentry·오프라인 큐 flush + 세션에 따라 온보딩 ↔ 메인 탭
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import {
  NotoSansKR_400Regular,
  NotoSansKR_500Medium,
  NotoSansKR_700Bold,
  useFonts,
} from '@expo-google-fonts/noto-sans-kr';

import { identify, initAnalytics, resetAnalytics } from '@/services/analytics';
import { initSentry } from '@/lib/sentry';
import { authService } from '@/features/auth/services/auth-service';
import { routineService } from '@/features/routines/services/routine-service-instance';
import { cancelScheduledFlush, clearDroppedItems } from '@/services/queue-flush';
import { OnboardingScreen, type OnboardingExit } from '@/features/auth/screens/OnboardingScreen';
import { ProfileCheckFailedScreen } from '@/features/auth/screens/ProfileCheckFailedScreen';
import { ActivePetProvider } from '@/features/pets/active-pet-context';
import { PendingInviteClaimer } from '@/features/follow/components/PendingInviteClaimer';
import { SharedLinkViewer } from '@/features/feed/components/SharedLinkViewer';
import { MainTabs } from './navigation';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

export default function App() {
  const [fontsLoaded] = useFonts({
    NotoSansKR_400Regular,
    NotoSansKR_500Medium,
    NotoSansKR_700Bold,
  });
  const [session, setSession] = useState<Session | null>(null);
  const [hasProfile, setHasProfile] = useState<boolean | null>(null);
  // 프로필 확인이 오류로 끝났다 — 온보딩(가입)으로 보내지 않고 재시도 화면을 띄운다 (#14/#15)
  const [profileCheckFailed, setProfileCheckFailed] = useState(false);
  const [profileCheckAttempt, setProfileCheckAttempt] = useState(0);
  // 온보딩 Ready 분기 — "첫 미션"은 오늘 탭, 기본은 홈 (Design v2.0 §5.3)
  const [initialTab, setInitialTab] = useState<OnboardingExit>('홈');
  // 마지막으로 본 사용자 — 바뀌면(로그아웃·다른 계정) 전역 캐시를 비운다 (#9).
  // QueryClient는 앱 수명 동안 하나라, 비우지 않으면 B로 로그인해도 A의 auth-uid·펫·동의가 남는다.
  const lastUserIdRef = useRef<string | null | undefined>(undefined);
  const onUserChanged = (userId: string | null) => {
    if (lastUserIdRef.current !== undefined && lastUserIdRef.current !== userId) {
      queryClient.clear();
      cancelScheduledFlush(); // 이전 계정의 큐 재시도 타이머를 끊는다 (#10)
      clearDroppedItems(); // 이전 계정의 "전송하지 못한 기록" 배너 목록도 비운다 (Check v2.10 G28)
    }
    lastUserIdRef.current = userId;
  };

  useEffect(() => {
    initSentry();
    initAnalytics();
    authService.getSession().then(({ data }) => {
      setSession(data.session);
      onUserChanged(data.session?.user.id ?? null);
      // 복원 세션도 계측 주체를 갖는다 — signup 경로의 identify(auth-service)와 짝 (Design §10)
      if (data.session) identify(data.session.user.id);
    });
    const { data: sub } = authService.onAuthStateChange(async (_event, next) => {
      onUserChanged(next?.user.id ?? null);
      setSession(next);
      if (next) identify(next.user.id);
      else resetAnalytics(); // 로그아웃 — 익명 상태로 리셋 (계정 간 이벤트 오염 방지)
    });

    // 오프라인 큐: 포그라운드 복귀 시 재전송 (멱등키가 중복 흡수 — Design §2.2)
    //
    // 전송에 성공했으면 화면이 서버 값을 다시 읽게 해야 한다. staleTime이 30초라
    // 무효화하지 않으면 재동기화 결과가 한동안 반영되지 않는다 — 오프라인에서 3건을
    // 완료하고 재접속한 뒤에도 오늘 탭이 옛 진행률을 보여줬다 (E2E 흐름 06에서 확인).
    const flushAndRefresh = async () => {
      const result = await routineService.flush();
      if (result.ok && result.value.done > 0) {
        void queryClient.invalidateQueries({ queryKey: ['routine-logs'] });
      }
      void queryClient.invalidateQueries({ queryKey: ['queue-pending'] });
    };

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flushAndRefresh();
    });
    void flushAndRefresh();

    return () => {
      sub.subscription.unsubscribe();
      appStateSub.remove();
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setHasProfile(null);
      setProfileCheckFailed(false);
      return;
    }
    // 확인 중 세션이 바뀌면(로그아웃·계정 전환) 늦게 온 결과를 버린다
    let cancelled = false;
    setProfileCheckFailed(false);
    void authService.hasProfile(session.user.id).then((result) => {
      if (cancelled) return;
      if (result === null) setProfileCheckFailed(true);
      else setHasProfile(result);
    });
    return () => {
      cancelled = true;
    };
  }, [session, profileCheckAttempt]);

  // hasProfile은 조회 전 null이다. `hasProfile === false`로만 판단하면 그 사이
  // MainTabs가 잠깐 렌더되고, TodayScreen이 마운트되며 알림 권한 Alert을 띄운다.
  // 화면은 곧 온보딩으로 돌아가지만 Alert은 남아 프로필 입력을 통째로 막는다
  // (E2E 실행 중 발견 — 프로필 화면의 모든 터치가 먹지 않았다).
  // 미확정일 때는 온보딩 쪽에 머문다.
  const onboarding = !session || hasProfile !== true;

  if (!fontsLoaded) return null; // 폰트 로드 전 스플래시 유지 (수 ms 수준)

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ActivePetProvider>
          {/* 초대 링크 클레임 (FR-28) — 세션·활성 펫 준비 시점에 자동 맞팔 */}
          <PendingInviteClaimer signedIn={session != null} />
          <NavigationContainer>
            {session && profileCheckFailed ? (
              <ProfileCheckFailedScreen onRetry={() => setProfileCheckAttempt((n) => n + 1)} />
            ) : onboarding ? (
              <OnboardingScreen
                signedIn={session != null}
                onProfileCreated={(tab) => {
                  setInitialTab(tab);
                  setHasProfile(true);
                }}
              />
            ) : (
              <MainTabs initialTab={initialTab} />
            )}
            {/* 공유 링크(/p/{id}·/@handle)로 들어온 대상 — 탭 위에 모달로 얹는다.
                온보딩 중에는 띄우지 않는다: 아직 볼 자격(세션)이 없다. */}
            {!onboarding && <SharedLinkViewer />}
          </NavigationContainer>
        </ActivePetProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
