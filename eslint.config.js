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
    files: ['apps/mobile/src/features/**/screens/**/*.tsx', 'apps/mobile/src/components/**/*.tsx'],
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
);
