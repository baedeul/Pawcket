// Application: 루틴 서비스 (Design §2.2·§4) — 낙관적 완료 + 오프라인 큐 + 멱등 RPC + 계측
// Result 반환, throw 금지 (Design §6.2). 화면은 supabase를 직접 만지지 않는다 (§9).
import { supabase } from '@/lib/supabase';
import { type QueueStore } from '@/lib/offline-queue';
import { newIdempotencyKey } from '@/lib/uuid';
import { slotFor, type SlotScheme } from '@/domain/routine-slots';
import { codeFromRpcHint, err, ok, type Result } from '@/domain/result';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';
import { RPC_TIMEOUT_MS, TIMED_OUT, flushPendingQueue, withTimeout } from '@/services/queue-flush';
import { currentSessionUserId } from '@/services/session';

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

export function createRoutineService(getStore: () => Promise<QueueStore>, timezone: string) {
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
            userId: await currentSessionUserId(), // 기록 소유자 (#10)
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
    async flush(): Promise<Result<{ done: number; retried: number; dropped: number; deferred: number }>> {
      // 큐는 하나이고 소비자는 여럿이다 — 종류별 RPC 라우팅은 공유 디스패처가 한다.
      // (이전엔 종류를 무시하고 complete_routine으로 보내 돌봄 기록이 drop됐다)
      return flushPendingQueue(getStore);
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
