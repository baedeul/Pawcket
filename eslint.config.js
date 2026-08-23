// ESLint flat config — conventions.md의 레이어 규칙 강제
// (import/order는 eslint-plugin-import가 ESLint 10 미지원이라 보류 — import-x 도입 시 재활성)
const tseslint = require('typescript-eslint');

module.exports = tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.expo/**',
      'supabase/functions/**',
      '**/*.config.js',
      '**/*.config.ts',
    ],
  },
  ...tseslint.configs.recommended.map((c) => ({ ...c, files: ['apps/mobile/src/**/*.{ts,tsx}'] })),
  {
    files: ['apps/mobile/src/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Domain 순수성: 어떤 외부 모듈도 import 금지 (conventions.md)
    files: ['apps/mobile/src/domain/**/*.ts'],
    ignores: ['apps/mobile/src/domain/**/__tests__/**'],
    rules: {
      // '**'가 슬래시 포함 경로까지 매치 ('*'는 단일 세그먼트만 — Act-2 교정)
      // 도메인 내부 상대 import는 허용 (conventions: "외부 패키지" 금지)
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['*', '**', '!./*', '!./**', '!../*', '!../**'] }] },
      ],
    },
  },
  {
    // Presentation은 lib/supabase 직접 접근 금지 — 서비스 계층 경유 (conventions.md)
    // components/**도 screens/**와 같은 Presentation 층이라 같은 경계를 받는다 —
    // 화면 대신 컴포넌트에서 lib/supabase를 바로 부르는 우회를 막는다.
    files: [
      'apps/mobile/src/features/**/screens/**/*.tsx',
      'apps/mobile/src/features/**/components/**/*.tsx',
      'apps/mobile/src/components/**/*.tsx',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/lib/supabase', '**/lib/supabase'],
              message: '화면은 서비스 계층을 경유하세요 (conventions.md 레이어 규칙)',
            },
          ],
        },
      ],
    },
  },
  {
    // 서비스 계층은 Result를 반환하고 던지지 않는다 (Design §6.2).
    // non-null 단언이 이 규약을 조용히 깨는 주된 경로였다 — `supabase.auth.getUser()`는
    // 세션이 없어도 거부하지 않고 `user: null`로 resolve하므로 `user.user!.id`가
    // 런타임 TypeError가 됐고, Result를 선언한 메서드가 거부된 프로미스를 돌려줬다.
    // 사용자에게는 에러 메시지가 아니라 크래시로 나온다 (v0.4 분석에서 8건 발견).
    // 대신 `@/services/session`의 currentUserId()를 쓴다.
    files: ['apps/mobile/src/**/services/**/*.ts', 'apps/mobile/src/services/**/*.ts'],
    ignores: ['apps/mobile/src/**/__tests__/**'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'error',
      // throw는 Result 규약을 우회하는 조용한 탈출구다 — 호출부가 result.ok를 확인하는
      // 대신 try/catch를 잊으면 그대로 크래시가 된다. 서비스 계층은 항상 err()로 반환한다.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ThrowStatement',
          message: '서비스 계층은 throw하지 않는다 — Result로 반환하세요 (Design §6.2)',
        },
      ],
    },
  },
);
