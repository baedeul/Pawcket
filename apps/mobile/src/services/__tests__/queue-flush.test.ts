// flushPendingQueue — 큐가 빌 때까지 배치 반복 + 오프라인(later)은 attempts를 태우지 않고 backoff 재시도 (#30)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const sessionUserId = vi.fn(async () => 'u1');
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    auth: { getSession: async () => ({ data: { session: { user: { id: await sessionUserId() } } } }) },
  },
}));
vi.mock('@/lib/sentry', () => ({ captureAppError: vi.fn() }));
vi.mock('@/services/analytics', () => ({ track: vi.fn() }));

import { createMemoryQueueStore, type QueueItem } from '@/lib/offline-queue';
import { cancelScheduledFlush, clearDroppedItems, flushPendingQueue, FLUSH_BATCH_SIZE, getDroppedItems, TIMED_OUT } from '../queue-flush';

const item = (i: number): QueueItem => ({
  id: `k${i}`,
  kind: 'complete_routine',
  payload: { p_idempotency_key: `k${i}` },
  attempts: 0,
  createdAt: i,
});

describe('flushPendingQueue', () => {
  beforeEach(() => {
    rpc.mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => {
    cancelScheduledFlush();
    clearDroppedItems();
    vi.useRealTimers();
  });

  it('다른 계정이 적재한 항목은 보내지 않고 남긴다 (#10)', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue({ ...item(1), userId: 'u1' });
    await store.enqueue({ ...item(2), userId: 'u2' });
    rpc.mockResolvedValue({ data: null, error: null });
    const r = await flushPendingQueue(async () => store);
    expect(r.ok && r.value.done).toBe(1);
    expect(await store.size()).toBe(1);
  });

  it('hint 없는 네트워크성 오류는 later — attempts를 소모하지 않는다 (#11)', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue(item(1));
    rpc.mockResolvedValue({ data: null, error: { message: 'FetchError', code: '' } });
    const r = await flushPendingQueue(async () => store);
    expect(r.ok && r.value.deferred).toBe(1);
    const [first] = await store.peekBatch(1);
    expect(first!.attempts).toBe(0);
  });

  it('PostgREST 스키마 오류는 retry로 소진된다', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue(item(1));
    rpc.mockResolvedValue({ data: null, error: { message: 'bad', code: 'PGRST202' } });
    const r = await flushPendingQueue(async () => store);
    expect(r.ok && r.value.retried).toBe(1);
    const [first] = await store.peekBatch(1);
    expect(first!.attempts).toBe(1);
  });

  it('log_care logged:false는 done으로 삼키지 않고 needs_confirm으로 내린다 (#12)', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue({ ...item(1), kind: 'log_care' });
    rpc.mockResolvedValue({ data: { logged: false, recent_recorder: 'x' }, error: null });
    const r = await flushPendingQueue(async () => store);
    expect(r.ok && r.value.dropped).toBe(1);
    expect(getDroppedItems().map((d) => d.reason)).toEqual(['needs_confirm']);
    expect(await store.size()).toBe(0);
  });

  it('배치 크기보다 많은 항목도 한 번의 호출로 전부 보낸다', async () => {
    const store = createMemoryQueueStore();
    for (let i = 0; i < FLUSH_BATCH_SIZE * 2 + 5; i++) await store.enqueue(item(i));
    rpc.mockResolvedValue({ data: null, error: null });
    const r = await flushPendingQueue(async () => store);
    expect(r.ok && r.value.done).toBe(FLUSH_BATCH_SIZE * 2 + 5);
    expect(await store.size()).toBe(0);
  });

  it('오프라인(응답 없음)이면 attempts를 올리지 않고 멈춘 뒤 재시도를 예약한다', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue(item(1));
    await store.enqueue(item(2));
    // 응답이 영원히 오지 않는 RPC → withTimeout이 TIMED_OUT을 돌려준다
    rpc.mockReturnValue(new Promise(() => {}));
    const pending = flushPendingQueue(async () => store);
    // RPC_TIMEOUT_MS(8s)에 TIMED_OUT → flush 종료, 재시도는 backoffMs(0)=1s 뒤 예약된다
    await vi.advanceTimersByTimeAsync(8_000);
    const r = await pending;
    expect(r.ok && r.value.deferred).toBe(2);
    expect(r.ok && r.value.done).toBe(0);
    const [first] = await store.peekBatch(1);
    expect(first!.attempts).toBe(0);
    expect(await store.size()).toBe(2);

    // 재시도 타이머: 서버가 살아나면 다음 시도에서 비운다
    rpc.mockResolvedValue({ data: null, error: null });
    await vi.advanceTimersByTimeAsync(1_100);
    expect(await store.size()).toBe(0);
  });

  it('도메인 오류(hint)는 폐기하고 나머지는 계속 보낸다', async () => {
    const store = createMemoryQueueStore();
    await store.enqueue(item(1));
    await store.enqueue(item(2));
    rpc
      .mockResolvedValueOnce({ data: null, error: { message: 'x', hint: 'FORBIDDEN' } })
      .mockResolvedValue({ data: null, error: null });
    const r = await flushPendingQueue(async () => store);
    expect(r.ok && r.value.dropped).toBe(1);
    expect(r.ok && r.value.done).toBe(1);
    expect(await store.size()).toBe(0);
  });

  void TIMED_OUT;
});
