// Application: 사용자 설정·동의 관리 (migration 0007 user_settings, 0001 consents)
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';
import { currentUserId } from '@/services/session';

export type ConsentType =
  | 'tos'
  | 'privacy'
  | 'location'
  | 'location_third_party'
  | 'media_ai_analysis'
  | 'marketing';

export interface ConsentRow {
  consent_type: ConsentType;
  granted: boolean;
  doc_version: string;
  decided_at: string;
}

/** 철회 불가(철회=탈퇴) — Design §5.1 확정 */
export const REQUIRED_CONSENTS: ReadonlySet<ConsentType> = new Set(['tos', 'privacy']);

export const settingsService = {
  /** 동의 현황 — consents UPDATE 시 이력은 DB 트리거가 자동 append (0001) */
  async listConsents(): Promise<Result<ConsentRow[]>> {
    const { data, error } = await supabase
      .from('consents')
      .select('consent_type, granted, doc_version, decided_at')
      .order('consent_type');
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as ConsentRow[]);
  },

  async setConsent(type: ConsentType, granted: boolean): Promise<Result<void>> {
    if (REQUIRED_CONSENTS.has(type) && !granted) {
      return err('CONSENT_REQUIRED', '필수 동의는 철회할 수 없어요. 철회하려면 계정을 삭제해 주세요.');
    }
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { error } = await supabase.from('consents').upsert({
      user_id: uid.value,
      consent_type: type,
      granted,
      doc_version: 'v1',
      decided_at: new Date().toISOString(),
    });
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    track('consent_decided', { type, granted });
    return ok(undefined);
  },
  async pushPromptSeen(): Promise<boolean> {
    const { data } = await supabase
      .from('user_settings')
      .select('push_prompt_seen')
      .maybeSingle();
    return data?.push_prompt_seen ?? false;
  },

  async markPushPromptSeen(): Promise<Result<void>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { error } = await supabase.from('user_settings').upsert({
      user_id: uid.value,
      push_prompt_seen: true,
      updated_at: new Date().toISOString(),
    });
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(undefined);
  },
};
