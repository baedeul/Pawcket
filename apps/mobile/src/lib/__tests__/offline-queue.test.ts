import { describe, expect, it } from 'vitest';
import {
  MAX_ATTEMPTS,
  backoffMs,
  createMemoryQueueStore,
  flushQueue,
  type QueueItem,
} from '../offline-queue';

const item = (id: string, attempts = 0): QueueItem => ({
  id,
  kind: 'complete_routine',
  payload: { p_idempotency_key: id },
  attempts,
  createdAt: Number(id.replace(/\D/g, '') || 0),
});

describe('offline queue (Design §2.2 — 재전송은 서버 멱등키가 흡수)', () => {
  it('동일 id 중복 enqueue는 1건만 유지 (멱등)', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue(item('a1'));
    await store.enqueue(item('a1'));
    expect(await store.size()).toBe(1);
  });

  it('done은 제거, retry는 attempts 증가', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue(item('a1'));
    await store.enqueue(item('a2'));
    const result = await flushQueue(store, async (it) => (it.id === 'a1' ? 'done' : 'retry'));
    expect(result).toEqual({ done: 1, retried: 1, dropped: 0, deferred: 0 });
    expect(await store.size()).toBe(1);
  });

  it('MAX_ATTEMPTS 도달 시 drop + onDrop 콜백', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue(item('a1', MAX_ATTEMPTS - 1));
    const dropped: string[] = [];
    const result = await flushQueue(store, async () => 'retry', {
      onDrop: (it) => dropped.push(it.id),
    });
    expect(result.dropped).toBe(1);
    expect(dropped).toEqual(['a1']);
    expect(await store.size()).toBe(0);
  });

  it('핸들러 throw는 retry로 처리', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue(item('a1'));
    const result = await flushQueue(store, async () => {
      throw new Error('network');
    });
    expect(result.retried).toBe(1);
  });

  it('생성 순서(FIFO)로 처리한다', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue(item('b2'));
    await store.enqueue(item('a1'));
    const order: string[] = [];
    await flushQueue(store, async (it) => {
      order.push(it.id);
      return 'done';
    });
    expect(order).toEqual(['a1', 'b2']);
  });

  it('백오프는 지수 증가 + 60초 상한', () => {
    expect(backoffMs(0)).toBe(1_000);
    expect(backoffMs(3)).toBe(8_000);
    expect(backoffMs(10)).toBe(60_000);
  });

  it("'later'는 attempts를 올리지 않고 그 자리에서 멈춘다 (오프라인 체류가 MAX_ATTEMPTS를 소모하지 않게)", async () => {
    const store = createMemoryQueueStore();
    await store.enqueue(item('l1'));
    await store.enqueue(item('l2'));
    await store.enqueue(item('l3'));
    const seen: string[] = [];
    const result = await flushQueue(store, async (it) => {
      seen.push(it.id);
      return it.id === 'l1' ? 'done' : 'later';
    });
    expect(result).toEqual({ done: 1, retried: 0, dropped: 0, deferred: 2 });
    expect(seen).toEqual(['l1', 'l2']); // l3는 시도조차 하지 않는다
    expect(await store.size()).toBe(2);
    const [next] = await store.peekBatch(1);
    expect(next!.attempts).toBe(0);
  });

  it('ownerId를 주면 그 계정 소유(또는 레거시 null) 항목만 꺼낸다 (#10)', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue({ ...item('o1'), userId: 'A' });
    await store.enqueue({ ...item('o2'), userId: 'B' });
    await store.enqueue({ ...item('o3'), userId: null });
    const forA = await store.peekBatch(10, 'A');
    expect(forA.map((i) => i.id).sort()).toEqual(['o1', 'o3']);
    const result = await flushQueue(store, async () => 'done', { ownerId: 'A' });
    expect(result.done).toBe(2);
    expect(await store.size()).toBe(1); // B의 항목은 남는다
  });
});
