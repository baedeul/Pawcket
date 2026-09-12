// Infrastructure: 오프라인 큐 싱글턴 — 실기기 sqlite, 로드 실패(테스트·웹) 시 메모리 폴백
import { createMemoryQueueStore, type QueueStore } from './offline-queue';
import { err } from '@/domain/result';
import { reported } from '@/services/error-reporter';

let storePromise: Promise<QueueStore> | null = null;
let memoryFallback = false;

/** sqlite를 못 열어 메모리 큐로 도는 중인가 — 앱을 닫으면 오프라인 기록이 사라진다 (점검 추가 위험 3) */
export function isQueueMemoryFallback(): boolean {
  return memoryFallback;
}

export function getQueueStore(): Promise<QueueStore> {
  if (!storePromise) {
    storePromise = (async () => {
      try {
        const { createSqliteQueueStore } = await import('./sqlite-queue-store');
        return await createSqliteQueueStore();
      } catch (cause) {
        // expo-sqlite 미가용 환경 폴백 — 조용히 넘기지 않고 Sentry에 남긴다
        memoryFallback = true;
        reported(err('UNKNOWN', '오프라인 큐 저장소를 열지 못해 메모리 큐로 대체', { cause, report: true }));
        return createMemoryQueueStore();
      }
    })();
  }
  return storePromise;
}
