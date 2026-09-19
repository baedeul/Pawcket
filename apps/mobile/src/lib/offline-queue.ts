// Infrastructure: 오프라인 우선 큐 (Design §2.2, §11.3 — expo-sqlite 자체 큐 확정)
// 코어 로직은 저장소 주입식으로 분리해 유닛 테스트 가능하게 한다.

export interface QueueItem {
  id: string; // idempotency key 겸용
  kind: string; // 'complete_routine' 등
  payload: Record<string, unknown>;
  attempts: number;
  createdAt: number;
  /** 적재한 계정 — 다른 계정 세션에서는 전송하지 않는다 (#10). 구버전 행은 null(레거시). */
  userId?: string | null;
}

export interface QueueStore {
  enqueue(item: QueueItem): Promise<void>;
  /** ownerId를 주면 그 계정 소유(또는 레거시 null) 항목만 */
  peekBatch(limit: number, ownerId?: string | null): Promise<QueueItem[]>;
  remove(id: string): Promise<void>;
  bumpAttempts(id: string): Promise<void>;
  size(): Promise<number>;
}

/**
 * - later: 서버에 닿지 못함(오프라인) — attempts를 올리지 않고 이번 flush를 멈춘다.
 *   재시도 타이머가 짧아져도(#30) 오프라인 체류 시간이 MAX_ATTEMPTS를 소모하지 않게.
 */
export type FlushHandler = (item: QueueItem) => Promise<'done' | 'retry' | 'drop' | 'later'>;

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
  options?: { batchSize?: number; onDrop?: (item: QueueItem) => void; ownerId?: string | null },
): Promise<{ done: number; retried: number; dropped: number; deferred: number }> {
  const batchSize = options?.batchSize ?? 20;
  let done = 0;
  let retried = 0;
  let dropped = 0;
  let deferred = 0;

  const batch = await store.peekBatch(batchSize, options?.ownerId);
  for (const item of batch) {
    let outcome: 'done' | 'retry' | 'drop' | 'later';
    try {
      outcome = await handler(item);
    } catch {
      outcome = 'retry';
    }
    if (outcome === 'later') {
      deferred = batch.length - done - retried - dropped;
      break;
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
  return { done, retried, dropped, deferred };
}

/** 테스트·초기 개발용 인메모리 저장소. 실기기에서는 sqlite-queue-store로 교체. */
export function createMemoryQueueStore(): QueueStore {
  const items = new Map<string, QueueItem>();
  return {
    async enqueue(item) {
      if (!items.has(item.id)) items.set(item.id, { ...item });
    },
    async peekBatch(limit, ownerId) {
      return [...items.values()]
        .filter((it) => ownerId == null || it.userId == null || it.userId === ownerId)
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(0, limit);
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
