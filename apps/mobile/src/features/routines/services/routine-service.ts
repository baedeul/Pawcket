// Application: 루틴 서비스 (Design §2.2·§4) — 낙관적 완료 + 오프라인 큐 + 멱등 RPC + 계측
// Result 반환, throw 금지 (Design §6.2). 화면은 supabase를 직접 만지지 않는다 (§9).
import { supabase } from '@/lib/supabase';
import { flushQueue, type QueueItem, type QueueStore } from '@/lib/offline-queue';
import { newIdempotencyKey } from '@/lib/uuid';
import { slotFor, type SlotScheme } from '@/domain/routine-slots';
import { codeFromRpcHint, err, ok, type Result } from '@/domain/result';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';

export interface CompleteRoutineResult {
  isNew: boolean;
  completedBy: string;
  logId: string;
  offline: boolean;
}

export interface RoutineRef {
  petId: string;
  routineId: string;
  type: string;
  slotScheme: SlotScheme;
  slots: string[] | null;
}

export interface Routine {
  id: string;
  pet_id: string;
  type: string;
  label: string | null;
  slot_scheme: SlotScheme;
  slots: string[] | null;
  active: boolean;
  sort_order: number;
}

export interface RoutineLog {
  id: string;
  routine_id: string;
  slot_key: string;
  completed_by: string | null;
  completed_at: string;
}

/**
 * 서버 응답을 기다리는 상한.
 *
 * React Native의 fetch에는 기본 타임아웃이 없다. 기내 모드에서는 TCP 연결 타임아웃이
 * 만료될 때까지 프로미스가 매달려 있고, Android 에뮬레이터 실측으로 약 3분이었다.
 * 이 상한이 없으면 아래 complete()의 "실패 시 큐 적재"가 그동안 실행되지 않는다.
 */
const RPC_TIMEOUT_MS = 8_000;

const TIMED_OUT = Symbol('rpc-timeout');

/**
 * 응답이 제한 시간 안에 오지 않으면 TIMED_OUT을 돌려준다.
 * 거부도 TIMED_OUT으로 접는다 — 호출부가 어차피 오프라인 경로로 보내야 하고,
 * 여기서 던지면 Result 규약이 깨진다 (Design §6.2).
 *
 * 시간이 지난 뒤 원래 요청이 성공하더라도 안전하다. 큐에 넣는 항목이 같은 멱등키를
 * 쓰므로 complete_routine이 서버에서 중복을 흡수한다.
 */
function withTimeout<T>(work: PromiseLike<T>, ms: number): Promise<T | typeof TIMED_OUT> {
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

export function createRoutineService(getStore: () => Promise<QueueStore>, timezone: string) {
  async function callRpc(item: QueueItem): Promise<'done' | 'retry' | 'drop'> {
    const result = await withTimeout(supabase.rpc('complete_routine', item.payload), RPC_TIMEOUT_MS);
    // 응답 없음 → 아직 오프라인. 큐에 남겨 다음 flush에서 다시 보낸다.
    if (result === TIMED_OUT) return 'retry';
    const { error } = result;
    if (!error) return 'done';
    // 도메인 오류(hint 존재)는 재시도 무의미, 네트워크성 오류만 재시도
    return error.hint ? 'drop' : 'retry';
  }

  return {
    async listRoutines(petId: string): Promise<Result<Routine[]>> {
      const { data, error } = await supabase
        .from('pet_routines')
        .select('*')
        .eq('pet_id', petId)
        .eq('active', true)
        .order('sort_order');
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      return ok(data as Routine[]);
    },

    async listTodayLogs(petId: string): Promise<Result<RoutineLog[]>> {
      let today: string;
      try {
        today = slotFor('daily', null, new Date(), timezone).slotDate;
      } catch (cause) {
        return reported(err('UNKNOWN', '오늘 날짜를 계산하지 못했어요.', { cause, report: true }));
      }
      const { data, error } = await supabase
        .from('routine_logs')
        .select('id, routine_id, slot_key, completed_by, completed_at')
        .eq('pet_id', petId)
        .eq('slot_date', today);
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      return ok(data as RoutineLog[]);
    },

    /** 낙관적 완료: 실패 시 큐 적재, 재접속 flush가 멱등키로 안전 재전송. */
    async complete(ref: RoutineRef, now: Date = new Date()): Promise<Result<CompleteRoutineResult>> {
      let slot;
      try {
        slot = slotFor(ref.slotScheme, ref.slots, now, timezone);
      } catch (cause) {
        return reported(err('UNKNOWN', '루틴 슬롯 설정이 잘못됐어요.', { cause, report: true }));
      }
      const idempotencyKey = newIdempotencyKey();
      const payload = {
        p_idempotency_key: idempotencyKey,
        p_pet_id: ref.petId,
        p_routine_id: ref.routineId,
        p_slot_date: slot.slotDate,
        p_slot_key: slot.slotKey,
      };

      // 서버에 닿지 못했을 때 — 큐에 적재하고 낙관적 성공을 돌려준다.
      // 적재까지 실패하면 기록이 어디에도 남지 않으므로 그때는 반드시 실패를 알린다.
      // (sqlite 쓰기가 던지면 c46d3da가 고친 것과 똑같은 실패 형태가 된다 — §6.2)
      const queueOffline = async (): Promise<Result<CompleteRoutineResult>> => {
        try {
          const store = await getStore();
          await store.enqueue({
            id: idempotencyKey,
            kind: 'complete_routine',
            payload,
            attempts: 0,
            createdAt: now.getTime(),
          });
        } catch (cause) {
          return reported(
            err('NETWORK', '기록을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.', {
              cause,
              report: true,
            }),
          );
        }
        track('routine_completed', { type: ref.type, is_new: true, offline: true });
        return ok({ isNew: true, completedBy: 'me', logId: idempotencyKey, offline: true });
      };

      const result = await withTimeout(supabase.rpc('complete_routine', payload), RPC_TIMEOUT_MS);
      // 응답이 없으면 오프라인으로 간주한다. 상한이 없으면 기내 모드에서 수 분 동안
      // 기록이 큐에도 서버에도 없어, 그 사이 앱을 종료하면 그대로 사라진다.
      if (result === TIMED_OUT) return queueOffline();

      const { data, error } = result;
      if (error) {
        const code = codeFromRpcHint(error.hint ?? undefined);
        if (code !== 'UNKNOWN') {
          return reported(err(code, error.message));
        }
        return queueOffline(); // 네트워크 등 일시 오류
      }

      const row = data as { log: { id: string }; is_new: boolean; completed_by: string };
      track('routine_completed', { type: ref.type, is_new: row.is_new, offline: false });
      if (row.is_new) track('xp_granted', { source: 'routine', amount: 10 });
      return ok({
        isNew: row.is_new,
        completedBy: row.completed_by,
        logId: row.log.id,
        offline: false,
      });
    },

    /**
      * 재접속·앱 포그라운드 시 호출 (App.tsx AppState 리스너).
      * 호출부가 `void`라 거부되면 unhandled rejection이 된다 — sqlite가 손상되면
      * 포그라운드로 돌아올 때마다 터진다. Result로 감싼다 (§6.2).
      */
    async flush(): Promise<Result<{ done: number; retried: number; dropped: number }>> {
      try {
        const store = await getStore();
        return ok(await flushQueue(store, callRpc));
      } catch (cause) {
        return reported(err('UNKNOWN', '대기 중인 기록을 전송하지 못했어요.', { cause, report: true }));
      }
    },

    async pendingCount(): Promise<Result<number>> {
      try {
        const store = await getStore();
        return ok(await store.size());
      } catch (cause) {
        return reported(err('UNKNOWN', '대기 건수를 읽지 못했어요.', { cause, report: true }));
      }
    },

    async undo(logId: string): Promise<Result<void>> {
      const { error } = await supabase.rpc('undo_routine', { p_log_id: logId });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      track('routine_undone');
      return ok(undefined);
    },
  };
}
