// Infrastructure: 오프라인 큐 싱글턴 — 실기기 sqlite, 로드 실패(테스트·웹) 시 메모리 폴백
import { createMemoryQueueStore, type QueueStore } from './offline-queue';

let storePromise: Promise<QueueStore> | null = null;

export function getQueueStore(): Promise<QueueStore> {
  if (!storePromise) {
    storePromise = (async () => {
      try {
        const { createSqliteQueueStore } = await import('./sqlite-queue-store');
        return await createSqliteQueueStore();
      } catch {
        return createMemoryQueueStore(); // expo-sqlite 미가용 환경 폴백
      }
    })();
  }
  return storePromise;
}
