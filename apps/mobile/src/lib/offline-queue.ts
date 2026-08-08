// Infrastructure: 오프라인 우선 큐 (Design §2.2, §11.3 — expo-sqlite 자체 큐 확정)
// 코어 로직은 저장소 주입식으로 분리해 유닛 테스트 가능하게 한다.

export interface QueueItem {
  id: string; // idempotency key 겸용
  kind: string; // 'complete_routine' 등
  payload: Record<string, unknown>;
  attempts: number;
  createdAt: number;
}

export interface QueueStore {
  enqueue(item: QueueItem): Promise<void>;
  peekBatch(limit: number): Promise<QueueItem[]>;
  remove(id: string): Promise<void>;
  bumpAttempts(id: string): Promise<void>;
  size(): Promise<number>;
}

export type FlushHandler = (item: QueueItem) => Promise<'done' | 'retry' | 'drop'>;

export const MAX_ATTEMPTS = 5;
export const BASE_BACKOFF_MS = 1_000;

export function backoffMs(attempts: number, base: number = BASE_BACKOFF_MS): number {
  return Math.min(base * 2 ** attempts, 60_000);
}

/**
 * 큐를 순서대로 비운다. 항목별 결과:
 * - done: 제거 (서버가 멱등키로 중복 흡수하므로 재전송은 안전)
 * - retry: attempts 증가, MAX_ATTEMPTS 도달 시 drop 처리 후 보고
 * - drop: 제거 (영구 실패 — 사용자 알림은 호출부 책임)
 */
export async function flushQueue(
  store: QueueStore,
  handler: FlushHandler,
  options?: { batchSize?: number; onDrop?: (item: QueueItem) => void },
): Promise<{ done: number; retried: number; dropped: number }> {
  const batchSize = options?.batchSize ?? 20;
  let done = 0;
  let retried = 0;
  let dropped = 0;

  const batch = await store.peekBatch(batchSize);
  for (const item of batch) {
    let outcome: 'done' | 'retry' | 'drop';
    try {
      outcome = await handler(item);
    } catch {
      outcome = 'retry';
    }
    if (outcome === 'done') {
      await store.remove(item.id);
      done += 1;
    } else if (outcome === 'drop' || item.attempts + 1 >= MAX_ATTEMPTS) {
      await store.remove(item.id);
      options?.onDrop?.(item);
      dropped += 1;
    } else {
      await store.bumpAttempts(item.id);
      retried += 1;
    }
  }
  return { done, retried, dropped };
}

/** 테스트·초기 개발용 인메모리 저장소. 실기기에서는 sqlite-queue-store로 교체. */
export function createMemoryQueueStore(): QueueStore {
  const items = new Map<string, QueueItem>();
  return {
    async enqueue(item) {
      if (!items.has(item.id)) items.set(item.id, { ...item });
    },
    async peekBatch(limit) {
      return [...items.values()].sort((a, b) => a.createdAt - b.createdAt).slice(0, limit);
    },
    async remove(id) {
      items.delete(id);
    },
    async bumpAttempts(id) {
      const it = items.get(id);
      if (it) it.attempts += 1;
    },
    async size() {
      return items.size;
    },
  };
}
