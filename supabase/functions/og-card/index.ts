// Edge Function: og-card — 공유 링크 미리보기 (Design v2.0 §2.2·§4, PRD v2.0 §25.5)
// 역할: /p/{post_id}·/@{handle} 요청에 OG 태그 HTML을 반환한다.
//   - 미설치: 스토어로 안내 / 설치: universal link가 앱을 연다 (랜딩웹 rewrite 경유)
//   - 공개 데이터만 조회: published 게시물 + pet_public_profiles 뷰. 비공개·숨김은 404.
// 인증 없음(공개 미리보기) — service role은 조회에만 쓰고 응답에 노출하지 않는다.
import { createClient } from 'npm:@supabase/supabase-js@2';

const APP_SCHEME = 'pawcket://';
const SITE_NAME = 'Pawcket';

// share_card_opened (§10) — 공유 카드가 열린 횟수. 익명 서버측 발행 (수신자 식별 불가·불필요).
// POSTHOG_PROJECT_KEY 미설정(로컬·CI)이면 no-op. 실패해도 응답을 막지 않는다.
function captureShareCardOpened(kind: 'post' | 'pet', target: string): void {
  // phc_는 공개 write-only 키(앱 바이너리에 동일 키 포함) — 시크릿이 아니라 상수다.
  // 로컬·CI는 SUPABASE_URL이 localhost라 env 게이트로 발행을 막는다.
  const isLocal = (Deno.env.get('SUPABASE_URL') ?? '').includes('localhost') ||
    (Deno.env.get('SUPABASE_URL') ?? '').includes('127.0.0.1') ||
    (Deno.env.get('SUPABASE_URL') ?? '').includes('kong');
  const key = Deno.env.get('POSTHOG_PROJECT_KEY') ??
    (isLocal ? null : 'phc_m4FeRoXAFtxo6RUrUXynHBKMaBwqiaoLjVwKdS5YDxN2');
  if (!key) return;
  fetch('https://us.i.posthog.com/capture/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: key,
      event: 'share_card_opened',
      distinct_id: 'og-card',
      properties: { kind, target, env: envFromProjectUrl() },
    }),
  }).catch(() => {});
}

// 배포 대상 프로젝트 ref로 환경 판정 (별도 env 주입 없이 결정적)
function envFromProjectUrl(): string {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  if (url.includes('obvptavokimkssaxdmdf')) return 'production';
  if (url.includes('yuowtahjkfzqhcgqluoi')) return 'preview';
  return 'development';
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // 경로 규약: /og-card/p/{id} 또는 /og-card/@{handle} (랜딩웹 rewrite가 붙여준다)
  const parts = url.pathname.split('/').filter(Boolean);
  const tail = parts.slice(parts.indexOf('og-card') + 1);

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const mediaBase = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/media/`;

  if (tail[0] === 'p' && tail[1]) {
    const { data: post } = await admin
      .from('posts')
      .select('id, body, status, author_pet_id, post_media(storage_path, media_type)')
      .eq('id', tail[1])
      .maybeSingle();
    if (!post || post.status !== 'published') return notFound();

    const { data: pet } = post.author_pet_id
      ? await admin
          .from('pet_public_profiles')
          .select('name, handle')
          .eq('id', post.author_pet_id)
          .maybeSingle()
      : { data: null };

    const media = (post.post_media as { storage_path: string; media_type: string }[]).find(
      (m) => m.media_type === 'image',
    );
    captureShareCardOpened('post', post.id as string);
    return html({
      title: pet ? `${pet.name} (@${pet.handle}) | ${SITE_NAME}` : SITE_NAME,
      description: (post.body as string | null) ?? '동물이 주인공이 되는 소셜 네트워크',
      image: media ? mediaBase + media.storage_path : null,
      deepLink: `${APP_SCHEME}post/${post.id}`,
    });
  }

  if (tail[0]?.startsWith('@')) {
    const handle = tail[0].slice(1).toLowerCase();
    const { data: pet } = await admin
      .from('pet_public_profiles')
      .select('id, name, handle, bio, avatar_path, follower_count')
      .eq('handle', handle)
      .maybeSingle();
    if (!pet) return notFound();

    captureShareCardOpened('pet', pet.handle as string);
    return html({
      title: `${pet.name} (@${pet.handle}) | ${SITE_NAME}`,
      description: (pet.bio as string | null) ?? `팔로워 ${pet.follower_count} · ${SITE_NAME}에서 만나요`,
      image: pet.avatar_path ? mediaBase + pet.avatar_path : null,
      deepLink: `${APP_SCHEME}pet/${pet.id}`,
    });
  }

  return notFound();
});

function html(input: {
  title: string;
  description: string;
  image: string | null;
  deepLink: string;
}): Response {
  const body = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(input.title)}</title>
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:title" content="${escapeHtml(input.title)}">
<meta property="og:description" content="${escapeHtml(input.description)}">
${input.image ? `<meta property="og:image" content="${escapeHtml(input.image)}">` : ''}
<meta name="twitter:card" content="${input.image ? 'summary_large_image' : 'summary'}">
</head>
<body>
<p>${escapeHtml(input.description)}</p>
<p><a href="${escapeHtml(input.deepLink)}">앱에서 열기</a></p>
<script>location.href=${JSON.stringify(input.deepLink)};</script>
</body>
</html>`;
  const headers = new Headers();
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'public, max-age=300');
  headers.set('X-OG-Card', 'v3');
  return new Response(body, { status: 200, headers });
}

function notFound(): Response {
  return new Response('Not Found', { status: 404 });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
