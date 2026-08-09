import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // 서비스 계층 테스트가 `@/...` 경로를 쓰려면 필요하다. 없으면 도메인·lib의
    // 상대 경로 모듈만 테스트할 수 있고, 서비스는 통째로 사각지대가 된다 (v0.4 분석 F).
    alias: { '@': fileURLToPath(new URL('./apps/mobile/src', import.meta.url)) },
  },
  test: {
    include: ['apps/**/src/**/__tests__/**/*.test.ts'],
    environment: 'node',
  },
});
