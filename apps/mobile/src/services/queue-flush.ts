// Application: 오프라인 큐 flush 디스패처 (Design §2.2)
//
// 큐 저장소는 싱글턴 하나인데 적재하는 서비스는 여럿이다(루틴·돌봄). 기존 flush 핸들러는
// item.kind를 보지 않고 무조건 complete_routine으로 보냈기 때문에, 다른 종류가 섞이면
// 그 RPC가 hint 있는 도메인 오류를 내고 → 'drop' → 기록이 조용히 사라진다.
// 종류별 RPC 매핑을 한 곳에 두고, 모르는 종류는 남의 RPC로 보내지 않는다.
import { supabase } from '@/lib/supabase';
import { flushQueue, type FlushHandler, type QueueStore } from '@/lib/offline-queue';
import { err, ok, type Result } from '@/domain/result';
import { reported } from '@/services/error-reporter';
import { track } from '@/services/analytics';

/**
 * 서버 응답을 기다리는 상한.
 *
 * React Native의 fetch에는 기본 타임아웃이 없다. 기내 모드에서는 TCP 연결 타임아웃이
 * 만료될 때까지 프로미스가 매달려 있고(Android 에뮬레이터 실측 약 3분), 그동안
 * "실패 시 큐 적재" 경로가 실행되지 않아 기록이 어디에도 없는 창이 생긴다.
 */
export const RPC_TIMEOUT_MS = 8_000;

export const TIMED_OUT = Symbol('rpc-timeout');

/**
 * 응답이 제한 시간 안에 오지 않으면 TIMED_OUT을 돌려준다.
 * 거부도 TIMED_OUT으로 접는다 — 호출부가 어차피 오프라인 경로로 보내야 하고,
 * 여기서 던지면 Result 규약이 깨진다 (Design §6.2).
 *
 * 시간이 지난 뒤 원래 요청이 성공하더라도 안전하다. 큐 항목이 같은 멱등키를 쓰므로
 * 서버 RPC가 중복을 흡수한다.
 */
export function withTimeout<T>(work: PromiseLike<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(TIMED_OUT), ms);
    Promise.resolve(work).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(TIMED_OUT);
      },
    );
  });
}

/** 큐 항목 종류 → 재전송할 RPC. 신규 오프라인 기록을 추가하면 여기에도 등록한다. */
export const QUEUE_RPC_BY_KIND: Readonly<Record<string, string>> = {
  complete_routine: 'complete_routine',
  confirm_sighting: 'confirm_sighting',
  log_care: 'log_care',
};

export const queueFlushHandler: FlushHandler = async (item) => {
  const fn = QUEUE_RPC_BY_KIND[item.kind];
  // 모르는 종류를 아무 RPC로나 보내면 그 RPC가 도메인 오류를 내고 항목이 drop된다.
  // 남겨두면 앱을 업데이트한 뒤 처리된다 (MAX_ATTEMPTS까지는 유예).
  if (!fn) return 'retry';

  const result = await withTimeout(supabase.rpc(fn, item.payload), RPC_TIMEOUT_MS);
  if (result === TIMED_OUT) return 'retry'; // 아직 오프라인 — 다음 flush에서 재시도
  const { error } = result;
  if (!error) return 'done';
  // 도메인 오류(hint 존재)는 재시도해도 같은 결과다. 네트워크성 오류만 재시도.
  if (!error.hint) return 'retry';
  // 폐기는 계측한다 — 0038의 slot_date ±3일 창이 실제 오프라인 체류 분포와 맞는지
  // 이 이벤트의 hint·kind 분포로 판단한다 (창을 조이거나 넓히는 근거).
  track('queue_item_dropped', { kind: item.kind, hint: error.hint });
  return 'drop';
};

/** 재접속·포그라운드 복귀 시 호출. 종류와 무관하게 큐 전체를 비운다. */
export async function flushPendingQueue(
  getStore: () => Promise<QueueStore>,
): Promise<Result<{ done: number; retried: number; dropped: number }>> {
  try {
    const store = await getStore();
    return ok(await flushQueue(store, queueFlushHandler));
  } catch (cause) {
    return reported(
      err('UNKNOWN', '대기 중인 기록을 전송하지 못했어요.', { cause, report: true }),
    );
  }
}
