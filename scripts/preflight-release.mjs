#!/usr/bin/env node
// 출시 빌드 사전 점검 (분석 v0.2 🔴 #7 · #8)
//
// PostHog·Sentry는 키가 없으면 조용히 no-op으로 동작한다. 로컬 개발에서는 의도된 동작이지만,
// 프로덕션 빌드에서 같은 일이 벌어지면 이벤트 수집 0건·crash-free 측정 불가 상태로 출시된다.
// 이 스크립트는 그 침묵을 빌드 실패로 바꾼다.
//
// 사용: npm run preflight:release
// EAS 빌드 전 또는 CI의 release 잡에서 실행한다.

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** 출시 빌드에 반드시 실제 값이 들어가야 하는 클라이언트 변수 */
const REQUIRED_CLIENT_VARS = [
  {
    name: 'EXPO_PUBLIC_SUPABASE_URL',
    why: '백엔드 접속',
  },
  {
    name: 'EXPO_PUBLIC_SUPABASE_ANON_KEY',
    why: '백엔드 접속',
  },
  {
    name: 'EXPO_PUBLIC_POSTHOG_KEY',
    why: '이벤트 태소노미 가동 (게이트 1 DoD) — 없으면 services/analytics.ts가 조기 반환해 track()이 전부 no-op',
  },
  {
    name: 'EXPO_PUBLIC_SENTRY_DSN',
    why: 'crash-free 99.5% 측정 (게이트 1 DoD) — 없으면 lib/sentry.ts가 조기 반환해 보고가 유실',
  },
  // 소셜 로그인도 같은 침묵의 실패를 한다. 키가 없으면 app.config.ts가 네이티브 플러그인을
  // 빼고 auth-service의 가용성 판정이 false가 되어 버튼이 조용히 사라진다. 개발 중에는
  // 의도된 동작이지만, 출시 빌드에서 벌어지면 소셜 로그인 없는 앱이 그대로 나간다.
  {
    name: 'EXPO_PUBLIC_KAKAO_APP_KEY',
    why: '카카오 로그인 (게이트 1 In Scope) — 없으면 플러그인 미포함으로 버튼이 숨는다',
  },
  {
    name: 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID',
    why: 'Google 로그인 — Android idToken의 aud이자 configure 필수값',
  },
  {
    name: 'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID',
    why: 'Google 로그인 — iOS URL 스킴 파생 원본이자 iOS idToken의 aud',
  },
];

/** eas.json build 프로파일 중 출시에 쓰이는 것 */
const RELEASE_PROFILES = ['preview', 'production'];

const problems = [];

let eas;
try {
  eas = JSON.parse(readFileSync(resolve(root, 'apps/mobile/eas.json'), 'utf8'));
} catch (e) {
  problems.push(`apps/mobile/eas.json을 읽을 수 없음: ${e.message}`);
}

const hasValue = (v) => typeof v === 'string' && v.trim() !== '';

// 변수는 셸 환경 또는 eas.json 프로파일 중 어느 쪽으로든 주입되면 된다.
// (EAS 대시보드 환경변수를 쓰는 경우 eas.json에는 없고 빌드 시점에 주입되므로,
//  그 경우엔 `eas env:list`로 확인한 값을 셸에 export한 뒤 이 스크립트를 돌린다)
for (const profile of RELEASE_PROFILES) {
  const env = eas?.build?.[profile]?.env ?? {};
  for (const { name, why } of REQUIRED_CLIENT_VARS) {
    if (hasValue(process.env[name]) || hasValue(env[name])) continue;
    problems.push(`${profile} 프로파일에 ${name} 없음 — ${why}`);
  }
}

// ---------------------------------------------------------------------------
// 환경 분리 검사
//
// "값이 있는지"만 보면 개발용 백엔드를 그대로 출시하는 사고를 막지 못한다.
// 실제로 한때 4개 프로파일이 모두 같은 Supabase 프로젝트를 가리키고 있었고,
// 그 상태로는 dev 빌드가 실사용자 DB에 기록한다.
// ---------------------------------------------------------------------------
const DEV_PROFILES = ['development', 'development-simulator'];
const warnings = [];

const urlOf = (profile) => eas?.build?.[profile]?.env?.EXPO_PUBLIC_SUPABASE_URL ?? '';
const isLocal = (url) => /^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0|10\.|192\.168\.)/.test(url);

const productionUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || urlOf('production');

if (isLocal(productionUrl)) {
  problems.push(
    `production이 로컬·사설망 주소를 가리킴 (${productionUrl}) — 출시 빌드가 백엔드에 닿지 못한다`,
  );
}

for (const dev of DEV_PROFILES) {
  const devUrl = urlOf(dev);
  if (!devUrl || !productionUrl) continue;
  if (devUrl === productionUrl) {
    problems.push(
      `${dev}와 production이 같은 백엔드를 가리킴 (${devUrl}) — ` +
        '개발 빌드가 실사용자 데이터에 기록한다',
    );
  }
}

if (urlOf('preview') && urlOf('production') && urlOf('preview') === urlOf('production')) {
  warnings.push(
    'preview와 production이 같은 백엔드를 공유한다. 내부 테스트 데이터가 운영 DB에 쌓인다. ' +
      '완전 분리하려면 별도 Supabase 프로젝트가 필요하다(유료).',
  );
}

for (const w of warnings) console.warn(`경고: ${w}`);

if (problems.length > 0) {
  console.error('\n출시 사전 점검 실패\n');
  for (const p of problems) console.error(`  - ${p}`);
  console.error(
    '\n해소 방법:\n' +
      '  1. PostHog 프로젝트 생성 → Project API Key\n' +
      '  2. Sentry 프로젝트 생성 → DSN\n' +
      '  3. Kakao Developers → 내 애플리케이션 → 앱 키의 "네이티브 앱 키"\n' +
      '     (카카오 로그인 활성화 + OpenID Connect 활성화가 선행돼야 idToken이 내려온다)\n' +
      '  4. Google Cloud → API 및 서비스 → 사용자 인증 정보 → OAuth 클라이언트 ID\n' +
      '     iOS용·웹 애플리케이션용 각각 생성 (Android용은 SHA-1 지문 등록만, ID는 안 쓴다)\n' +
      '  5. eas env:create --environment production --name <NAME> --value <VALUE> 로 각각 주입\n' +
      '  6. 다시 npm run preflight:release\n',
  );
  process.exit(1);
}

console.log(
  `출시 사전 점검 통과 — 클라이언트 필수 변수 ${REQUIRED_CLIENT_VARS.length}종 확인됨`,
);
