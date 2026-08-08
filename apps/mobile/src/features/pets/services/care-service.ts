// Application: 건강 일정 서비스 (FR-15 — care_schedules는 0003에서 스키마·RLS·인덱스 완비)
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';

export type CareKind = 'vaccination' | 'grooming' | 'medication' | 'checkup' | 'custom';

export interface CareSchedule {
  id: string;
  pet_id: string;
  kind: CareKind;
  title: string;
  due_at: string;
  done_at: string | null;
  note: string | null;
}

export const careService = {
  /** 다가오는 일정 — 오늘 탭 "다가오는 일정" 섹션용 (여러 pet 합산, due 순) */
  async listUpcoming(petIds: string[], days = 60): Promise<Result<CareSchedule[]>> {
    if (petIds.length === 0) return ok([]);
    const until = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
    const { data, error } = await supabase
      .from('care_schedules')
      .select('*')
      .in('pet_id', petIds)
      .is('done_at', null)
      .lte('due_at', until)
      .order('due_at', { ascending: true })
      .limit(10);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as CareSchedule[]);
  },

  async listForPet(petId: string): Promise<Result<CareSchedule[]>> {
    const { data, error } = await supabase
      .from('care_schedules')
      .select('*')
      .eq('pet_id', petId)
      .order('due_at', { ascending: true });
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as CareSchedule[]);
  },

  async create(input: {
    petId: string;
    kind: CareKind;
    title: string;
    dueAt: Date;
    note?: string;
  }): Promise<Result<CareSchedule>> {
    const { data, error } = await supabase
      .from('care_schedules')
      .insert({
        pet_id: input.petId,
        kind: input.kind,
        title: input.title,
        due_at: input.dueAt.toISOString(),
        note: input.note ?? null,
      })
      .select()
      .single();
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    track('care_schedule_created', { kind: input.kind });
    return ok(data as CareSchedule);
  },

  async markDone(id: string): Promise<Result<void>> {
    const { error } = await supabase
      .from('care_schedules')
      .update({ done_at: new Date().toISOString() })
      .eq('id', id);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(undefined);
  },

  async remove(id: string): Promise<Result<void>> {
    const { error } = await supabase.from('care_schedules').delete().eq('id', id);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(undefined);
  },
};
