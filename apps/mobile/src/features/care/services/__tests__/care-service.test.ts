import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createMemoryQueueStore } from '@/lib/offline-queue';

const rpc = vi.fn();
const from = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
    from: (...args: unknown[]) => from(...args),
    // flush는 로컬 세션 계정 소유 항목만 보낸다 (#10) — 세션이 있어야 flush가 돈다
    auth: { getSession: async () => ({ data: { session: { user: { id: '00000000-0000-0000-0000-0000000000aa' } } } }) },
  },
}));
vi.mock('@/lib/sentry', () => ({ captureAppError: vi.fn() }));
vi.mock('@/services/analytics', () => ({ track: vi.fn() }));
vi.mock('@/services/session', () => ({
  currentUserId: vi.fn(async () => ({ ok: true, value: '00000000-0000-0000-0000-0000000000aa' })),
  currentSessionUserId: vi.fn(async () => '00000000-0000-0000-0000-0000000000aa'),
}));

const { createCareService } = await import('../care-service');
const { flushPendingQueue, queueFlushHandler } = await import('@/services/queue-flush');

const ANIMAL = { type: 'community_animal' as const, id: '33333333-3333-3333-3333-333333333333' };
const COORDS = { lat: 37.501, lng: 127.001 };

describe('careService.logCare — 상태 기반 중복 안내 (차단 아님)', () => {
  let store: ReturnType<typeof createMemoryQueueStore>;
  let service: ReturnType<typeof createCareService>;

  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
    store = createMemoryQueueStore();
    service = createCareService(async () => store);
  });

  it('최근 기록이 있으면 기록하지 않고 누가·언제인지 돌려준다', async () => {
    rpc.mockResolvedValue({
      data: [{ logged: false, recent_recorder: 'minji', recent_minutes_ago: 37 }],
      error: null,
    });
    const result = await service.logCare(ANIMAL, 'fed', COORDS);
    expect(result).toMatchObject({
      ok: true,
      value: { logged: false, recentRecorder: 'minji', recentMinutesAgo: 37 },
    });
    expect(await store.size()).toBe(0);
  });

  it('force로 다시 부르면 기록된다 — 의료 판단이 아니라 정보 공유다', async () => {
    rpc.mockResolvedValue({
      data: [{ logged: true, recent_recorder: null, recent_minutes_ago: null }],
      error: null,
    });
    const result = await service.logCare(ANIMAL, 'fed', COORDS, { force: true });
    expect(result).toMatchObject({ ok: true, value: { logged: true, offline: false } });
    expect(rpc).toHaveBeenCalledWith('log_care', expect.objectContaining({ p_force: true }));
  });

  it('도메인 오류(hint)는 큐에 넣지 않고 그대로 알린다', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { message: 'animal suspended', hint: 'ANIMAL_SUSPENDED' },
    });
    const result = await service.logCare(ANIMAL, 'fed', COORDS);
    expect(result).toMatchObject({ ok: false, error: { code: 'ANIMAL_SUSPENDED' } });
    expect(await store.size()).toBe(0);
  });

  it('네트워크 오류면 큐에 적재한다 (길에서 쓰는 기능)', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Network request failed', hint: '' } });
    const result = await service.logCare(ANIMAL, 'watered', COORDS);
    expect(result).toMatchObject({ ok: true, value: { logged: true, offline: true } });
    const batch = await store.peekBatch(10);
    expect(batch).toHaveLength(1);
    expect(batch[0]!.kind).toBe('log_care');
    expect(batch[0]!.payload).toMatchObject({ p_kind: 'watered' });
  });
});

describe('careService.confirmSighting — "이 아이 맞아요"', () => {
  let store: ReturnType<typeof createMemoryQueueStore>;
  let service: ReturnType<typeof createCareService>;

  beforeEach(() => {
    rpc.mockReset();
    store = createMemoryQueueStore();
    service = createCareService(async () => store);
  });

  it('응답이 오면 큐를 쓰지 않는다', async () => {
    rpc.mockResolvedValue({ data: [{ id: 's1' }], error: null });
    const result = await service.confirmSighting(ANIMAL, ['sighted', 'fed'], COORDS);
    expect(result).toMatchObject({ ok: true, value: { offline: false } });
    expect(await store.size()).toBe(0);
  });

  it('오프라인이면 큐에 적재하고 낙관적 성공을 준다', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Network request failed', hint: '' } });
    const result = await service.confirmSighting(ANIMAL, ['sighted'], COORDS);
    expect(result).toMatchObject({ ok: true, value: { offline: true } });
    const batch = await store.peekBatch(10);
    expect(batch).toHaveLength(1);
    expect(batch[0]!.kind).toBe('confirm_sighting');
    // 멱등키가 payload와 큐 항목 id에 같이 실려야 재전송이 중복을 만들지 않는다
    expect(batch[0]!.payload).toMatchObject({ p_idempotency_key: batch[0]!.id });
  });

  it('큐 적재까지 실패하면 반드시 실패를 알린다 (기록이 어디에도 없다)', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Network request failed', hint: '' } });
    const broken = createCareService(async () => {
      throw new Error('sqlite corrupt');
    });
    const result = await broken.confirmSighting(ANIMAL, ['sighted'], COORDS);
    expect(result).toMatchObject({ ok: false, error: { code: 'NETWORK' } });
  });

  it('아직 지원하지 않는 주체(pet)는 Result 오류로 거절한다 — throw 금지', async () => {
    const result = await service.confirmSighting(
      { type: 'pet', id: '11111111-1111-1111-1111-111111111111' },
      ['sighted'],
      COORDS,
    );
    expect(result.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('큐 flush 디스패치 — 종류별 RPC 라우팅', () => {
  let store: ReturnType<typeof createMemoryQueueStore>;

  beforeEach(() => {
    rpc.mockReset();
    store = createMemoryQueueStore();
  });

  it('★돌봄 기록을 complete_routine으로 보내지 않는다 (그러면 조용히 drop된다)', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await store.enqueue({
      id: 'q1',
      kind: 'log_care',
      payload: { p_kind: 'fed' },
      attempts: 0,
      createdAt: Date.now(),
    });
    const result = await flushPendingQueue(async () => store);
    expect(result).toMatchObject({ ok: true, value: { done: 1 } });
    expect(rpc).toHaveBeenCalledWith('log_care', { p_kind: 'fed' });
    expect(rpc).not.toHaveBeenCalledWith('complete_routine', expect.anything());
  });

  it('루틴 항목은 그대로 complete_routine으로 간다 (무회귀)', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await store.enqueue({
      id: 'q2',
      kind: 'complete_routine',
      payload: { p_pet_id: 'p' },
      attempts: 0,
      createdAt: Date.now(),
    });
    await flushPendingQueue(async () => store);
    expect(rpc).toHaveBeenCalledWith('complete_routine', { p_pet_id: 'p' });
  });

  it('모르는 종류는 남의 RPC로 보내지 않고 큐에 남긴다', async () => {
    const outcome = await queueFlushHandler({
      id: 'q3',
      kind: 'future_kind',
      payload: {},
      attempts: 0,
      createdAt: Date.now(),
    });
    expect(outcome).toBe('retry');
    expect(rpc).not.toHaveBeenCalled();
  });
});


describe('careService — 길동물 개인 별명 (V1.1)', () => {
  let service: ReturnType<typeof createCareService>;

  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
    service = createCareService(async () => createMemoryQueueStore());
  });

  it('31자 별명은 서버에 가기 전에 거절한다 — 서버 제약(0031)과 같은 규칙', async () => {
    const result = await service.setAlias(ANIMAL, '가'.repeat(31));
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(from).not.toHaveBeenCalled();
  });

  it('별명은 다듬어서 upsert한다 — 같은 아이에 다시 지으면 갈아끼운다', async () => {
    const upsert = vi.fn(async () => ({ error: null }));
    from.mockReturnValue({ upsert });
    const result = await service.setAlias(ANIMAL, '  치즈  ');
    expect(result.ok).toBe(true);
    expect(from).toHaveBeenCalledWith('animal_aliases');
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ alias: '치즈', animal_id: ANIMAL.id }),
      expect.objectContaining({ onConflict: 'user_id,animal_id' }),
    );
  });

  it('내가 돌보는 아이들 — 별명이 있으면 별명이, 없으면 공용 이름이 표기명이 된다', async () => {
    const A = '33333333-3333-3333-3333-333333333333';
    const B = '44444444-4444-4444-4444-444444444444';
    from.mockImplementation((table: string) => {
      if (table === 'animal_contributors') {
        return {
          select: () => ({
            eq: async () => ({
              data: [
                { animal_id: A, tier: 'contributor' },
                { animal_id: B, tier: 'trusted' },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === 'community_animal_cards') {
        return {
          select: () => ({
            in: async () => ({
              data: [
                { id: A, name: '삼색이' },
                { id: B, name: '누렁이' },
              ],
              error: null,
            }),
          }),
        };
      }
      // animal_aliases — RLS가 내 것만 준다 (A에만 별명이 있는 상황)
      return {
        select: () => ({
          eq: async () => ({ data: [{ animal_id: A, alias: '치즈' }], error: null }),
        }),
      };
    });

    const result = await service.listMyCaredAnimals();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byId = new Map(result.value.map((c) => [c.id, c]));
    expect(byId.get(A)).toMatchObject({ alias: '치즈', display_name: '치즈' });
    expect(byId.get(B)).toMatchObject({ alias: null, display_name: '누렁이', tier: 'trusted' });
  });
});

describe('careService.listNearby — 별명 맵 실패 폴백 (H-11)', () => {
  let service: ReturnType<typeof createCareService>;

  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
    service = createCareService(async () => createMemoryQueueStore());
  });

  it('별명 조회(animal_aliases)가 오류를 돌려줘도 listNearby는 실패하지 않고 공용 이름으로 폴백한다', async () => {
    const A = '33333333-3333-3333-3333-333333333333';
    rpc.mockResolvedValue({
      data: [{ animal_id: A, approx_distance_m: 120 }],
      error: null,
    });
    from.mockImplementation((table: string) => {
      if (table === 'community_animal_cards') {
        return {
          select: () => ({
            in: async () => ({ data: [{ id: A, name: '공용이름' }], error: null }),
          }),
        };
      }
      // animal_aliases — listAliasMap()은 error를 무시하고 빈 맵으로 폴백한다
      // (care-service.ts:98-101, 설계대로). data는 항상 null이 아니라 실제 오류 응답 형태.
      return {
        select: async () => ({ data: null, error: { message: 'RLS denied', hint: '' } }),
      };
    });

    const result = await service.listNearby(COORDS);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(1);
    // 별명 맵이 비어 있으니 aliases.get(id) ?? card.name → card.name(공용 이름)으로 떨어진다
    expect(result.value[0]).toMatchObject({ id: A, display_name: '공용이름' });
  });
});
