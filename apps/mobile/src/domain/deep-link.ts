// Domain: 딥링크 경로 해석 (PRD v2.0 §25.5 성장 루프)
//
// 이 규약은 네 곳이 같은 값을 알고 있어야 성립한다:
//   ① 공유 URL 생성   — feed-service(`/p/{id}`) · invite-service(`/@{handle}`)
//   ② AASA           — paths ["/p/*", "/@*"]  (pawcketapp.com/.well-known/…)
//   ③ Android intentFilters — pathPrefix "/p/" · "/@"  (app.config.ts)
//   ④ og-card / api/og — 미리보기 렌더
// 하나만 어긋나도 "링크는 열리는데 아무 데도 안 간다"가 된다 — 실제로 그 상태였다
// (앱에 라우팅이 아예 없어서 공유 링크가 홈 탭에 착지했다).
//
// 그래서 해석을 화면이 아니라 여기에 두고 테스트로 고정한다.

export type DeepLinkTarget =
  | { kind: 'post'; postId: string }
  | { kind: 'profile'; handle: string };

const POST_PATH = /^\/p\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const PROFILE_PATH = /^\/@([a-z0-9_.]{3,30})$/i;

/**
 * 링크가 가리키는 대상. 해석할 수 없으면 null.
 *
 * universal link(`https://pawcketapp.com/...`)와 커스텀 스킴(`pawcket://...`)을 모두 받는다 —
 * 스킴 링크는 호스트 자리에 경로 첫 조각이 오므로 URL 파서에 기대지 않고 문자열로 자른다.
 */
export function parseDeepLink(url: string | null | undefined): DeepLinkTarget | null {
  if (!url) return null;

  let path: string;
  if (url.startsWith('pawcket://')) {
    // pawcket://p/{id} · pawcket://@handle → 경로만 남긴다
    path = '/' + url.slice('pawcket://'.length);
  } else {
    const match = /^https?:\/\/[^/]+(\/[^?#]*)/i.exec(url);
    if (!match?.[1]) return null;
    path = match[1];
  }

  // 쿼리·해시는 위에서 잘렸지만 스킴 경로에는 남을 수 있다
  path = path.split('?')[0]?.split('#')[0] ?? '';
  // 끝의 슬래시는 무시한다 (/p/{id}/ 로 공유되는 경우)
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);

  const post = POST_PATH.exec(path);
  if (post?.[1]) return { kind: 'post', postId: post[1].toLowerCase() };

  const profile = PROFILE_PATH.exec(path);
  if (profile?.[1]) return { kind: 'profile', handle: profile[1].toLowerCase() };

  return null;
}
