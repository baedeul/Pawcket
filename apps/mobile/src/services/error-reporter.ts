// Application: Result 에러 보고 funnel — 서비스 반환 직전에 감싸면 report=true 에러가 Sentry로 간다.
import { captureAppError } from '@/lib/sentry';
import type { Result } from '@/domain/result';

export function reported<T>(result: Result<T>): Result<T> {
  if (!result.ok) captureAppError(result.error);
  return result;
}
