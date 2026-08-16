// Vercel API 함수: 공유 카드 HTML 서빙 — 🔴#14 수정
//
// Supabase는 Edge Function의 text/html 응답을 text/plain으로 강제 재작성한다
// (플랫폼 정책 — supabase.co 도메인에서 웹페이지 서빙 차단, Pro+커스텀 도메인만 예외).
// 그래서 HTML "서빙"은 여기(pawcketapp.com)가 맡고, og-card EF는 데이터 조회·HTML 생성·
// share_card_opened 계측의 소유권을 유지한다 — 이 함수는 본문을 그대로 받아
// Content-Type만 바로잡는 얇은 프록시다.
//
// 라우팅: vercel.json rewrites가 /p/:id·/@:handle 을 /api/og?path=... 로 보낸다.

const OG_CARD_BASE = 'https://obvptavokimkssaxdmdf.supabase.co/functions/v1/og-card';

export default async function handler(req, res) {
  const path = typeof req.query.path === 'string' ? req.query.path : '';
  // 허용 경로만 통과 — 개방 프록시가 되지 않게 한다
  if (!/^\/(p\/[0-9a-f-]{36}|@[a-z0-9_.]{3,30})$/i.test(path)) {
    res.status(404).send('Not Found');
    return;
  }

  const upstream = await fetch(OG_CARD_BASE + path, {
    headers: { 'X-Forwarded-Host': 'pawcketapp.com' },
  });
  if (!upstream.ok) {
    res.status(upstream.status).send('Not Found');
    return;
  }

  const body = await upstream.text();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
  res.status(200).send(body);
}
