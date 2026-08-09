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

export function createRoutineService(getStore: () => Promise<QueueStore>, timezone: string) {
  async function callRpc(item: QueueItem): Promise<'done' | 'retry' | 'drop'> {
    const { error } = await supabase.rpc('complete_routine', item.payload);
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
      const today = slotFor('daily', null, new Date(), timezone).slotDate;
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

      const { data, error } = await supabase.rpc('complete_routine', payload);
      if (error) {
        const code = codeFromRpcHint(error.hint ?? undefined);
        if (code !== 'UNKNOWN') {
          return reported(err(code, error.message));
        }
        // 네트워크 등 일시 오류 → 큐 적재 (낙관적 성공)
        const store = await getStore();
        await store.enqueue({
          id: idempotencyKey,
          kind: 'complete_routine',
          payload,
          attempts: 0,
          createdAt: now.getTime(),
        });
        track('routine_completed', { type: ref.type, is_new: true, offline: true });
        return ok({ isNew: true, completedBy: 'me', logId: idempotencyKey, offline: true });
      }

      const row = data as { log: { id: string }; is_new: boolean; completed_by: string };
      track('routine_completed', { type: ref.type, is_new: row.is_new, offline: false });
      return ok({
        isNew: row.is_new,
        completedBy: row.completed_by,
        logId: row.log.id,
        offline: false,
      });
    },

    /** 재접속·앱 포그라운드 시 호출 (App.tsx AppState 리스너) */
    async flush() {
      const store = await getStore();
      return flushQueue(store, callRpc);
    },

    async pendingCount(): Promise<number> {
      const store = await getStore();
      return store.size();
    },

    async undo(logId: string): Promise<Result<void>> {
      const { error } = await supabase.rpc('undo_routine', { p_log_id: logId });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      track('routine_undone');
      return ok(undefined);
    },
  };
}
