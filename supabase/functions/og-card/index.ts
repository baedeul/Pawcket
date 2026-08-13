// Edge Function: og-card — 공유 링크 미리보기 (Design v2.0 §2.2·§4, PRD v2.0 §25.5)
// 역할: /p/{post_id}·/@{handle} 요청에 OG 태그 HTML을 반환한다.
//   - 미설치: 스토어로 안내 / 설치: universal link가 앱을 연다 (랜딩웹 rewrite 경유)
//   - 공개 데이터만 조회: published 게시물 + pet_public_profiles 뷰. 비공개·숨김은 404.
// 인증 없음(공개 미리보기) — service role은 조회에만 쓰고 응답에 노출하지 않는다.
import { createClient } from 'npm:@supabase/supabase-js@2';

const APP_SCHEME = 'pawcket://';
const SITE_NAME = 'Pawcket';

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
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
  });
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
