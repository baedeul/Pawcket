import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMemoryQueueStore } from '@/lib/offline-queue';

const rpc = vi.fn();

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));
vi.mock('@/lib/sentry', () => ({ captureAppError: vi.fn() }));
vi.mock('@/services/analytics', () => ({ track: vi.fn() }));

const { createRoutineService } = await import('../routine-service');

const REF = {
  petId: '11111111-1111-1111-1111-111111111111',
  routineId: '22222222-2222-2222-2222-222222222222',
  type: 'meal',
  slotScheme: 'daily' as const,
  slots: null,
};

describe('routineService.complete — 오프라인 durability', () => {
  let store: ReturnType<typeof createMemoryQueueStore>;
  let service: ReturnType<typeof createRoutineService>;

  beforeEach(() => {
    rpc.mockReset();
    store = createMemoryQueueStore();
    service = createRoutineService(async () => store, 'Asia/Seoul');
  });

  afterEach(() => vi.useRealTimers());

  it('응답이 오면 큐를 쓰지 않는다', async () => {
    rpc.mockResolvedValue({
      data: { log: { id: 'log-1' }, is_new: true, completed_by: 'me' },
      error: null,
    });
    const result = await service.complete(REF);
    expect(result).toMatchObject({ ok: true, value: { offline: false } });
    expect(await store.size()).toBe(0);
  });

  it('네트워크 오류면 큐에 적재한다', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Network request failed', hint: '' } });
    const result = await service.complete(REF);
    expect(result).toMatchObject({ ok: true, value: { offline: true } });
    expect(await store.size()).toBe(1);
  });

  // 이번 사이클에 실기기에서 발견한 결함의 회귀 테스트다.
  // RN의 fetch에는 기본 타임아웃이 없어, 기내 모드에서는 응답도 오류도 오지 않은 채
  // 프로미스가 수 분간 매달려 있었다. 그동안 기록은 큐에도 서버에도 없어
  // 앱을 종료하면 사용자가 완료로 본 기록이 그대로 사라졌다.
  it('응답이 아예 오지 않아도 제한 시간 뒤 큐에 적재한다', async () => {
    vi.useFakeTimers();
    rpc.mockReturnValue(new Promise(() => {})); // 영원히 미결

    const pending = service.complete(REF);
    expect(await store.size()).toBe(0); // 아직은 대기 중

    await vi.advanceTimersByTimeAsync(8_000);

    const result = await pending;
    expect(result).toMatchObject({ ok: true, value: { offline: true } });
    expect(await store.size()).toBe(1);
  });

  it('도메인 오류(hint 있음)는 큐에 넣지 않고 그대로 알린다', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { message: '이미 완료된 슬롯이에요.', hint: 'DUPLICATE_SLOT' },
    });
    const result = await service.complete(REF);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('DUPLICATE_SLOT');
    expect(await store.size()).toBe(0);
  });
});
