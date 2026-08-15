// Infrastructure: Sentry 초기화·보고 (Design §6.2 — AppError.report=true 자동 보고 funnel)
import * as Sentry from '@sentry/react-native';
import type { AppError } from '@/domain/result';

export function initSentry(): void {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn) return; // 로컬 개발에서는 미설정 허용
  Sentry.init({
    dsn,
    tracesSampleRate: 0.2,
    // preview/production 분리 — 같은 프로젝트, environment 필터 (crash-free는 production만 집계)
    environment: process.env.EXPO_PUBLIC_APP_ENV ?? 'development',
  });
}

export function captureAppError(error: AppError): void {
  if (!error.report) return;
  Sentry.captureException(error.cause ?? new Error(`[${error.code}] ${error.message}`), {
    tags: { app_error_code: error.code },
  });
}
