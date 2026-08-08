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

if (problems.length > 0) {
  console.error('\n출시 사전 점검 실패\n');
  for (const p of problems) console.error(`  - ${p}`);
  console.error(
    '\n해소 방법:\n' +
      "  1. PostHog 프로젝트 생성 → Project API Key\n" +
      '  2. Sentry 프로젝트 생성 → DSN\n' +
      '  3. eas env:create --environment production --name EXPO_PUBLIC_POSTHOG_KEY --value <key>\n' +
      '     eas env:create --environment production --name EXPO_PUBLIC_SENTRY_DSN --value <dsn>\n' +
      '  4. 다시 npm run preflight:release\n',
  );
  process.exit(1);
}

console.log('출시 사전 점검 통과 — 클라이언트 필수 변수 4종 확인됨');
