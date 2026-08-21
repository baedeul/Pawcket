// Application: 현재 사용자 UUID를 화면에서 쓰기 위한 훅
//
// "내 게시물인가?"는 posts.actor_user_id와 auth uid의 비교다. 서비스들은
// currentUserId()(session.ts)를 쓰지만 화면엔 동기적으로 쥘 값이 필요해 쿼리로 감싼다.
// 세션이 살아 있는 동안 uid는 불변이므로 staleTime을 무한으로 둔다 — 로그아웃/재로그인은
// 앱 상태 자체가 바뀌는 경로라 캐시 걱정이 없다.
import { useQuery } from '@tanstack/react-query';

import { currentUserId } from '@/services/session';

/** 현재 로그인 사용자 UUID. 미로그인·로딩 중엔 null. */
export function useAuthUserId(): string | null {
  const query = useQuery({
    queryKey: ['auth-uid'],
    staleTime: Infinity,
    queryFn: async () => {
      const result = await currentUserId();
      return result.ok ? result.value : null;
    },
  });
  return query.data ?? null;
}
