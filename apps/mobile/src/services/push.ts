// Application: 푸시 토큰 등록 (FR-14 클라이언트 측 — 발송은 push-dispatch EF)
// 권한 요청 시점·설명 UI는 Presentation 책임 (PRD 8.4: 필요성 설명 후 요청)
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import { reported } from '@/services/error-reporter';
import { currentUserId } from '@/services/session';

export type PushPermissionStatus = 'granted' | 'denied' | 'undetermined';

export const pushService = {
  /** 'undetermined'면 Presentation이 설명 후 requestAndRegister를 호출한다 */
  async permissionStatus(): Promise<Result<PushPermissionStatus>> {
    try {
      const { status } = await Notifications.getPermissionsAsync();
      return ok(status as PushPermissionStatus);
    } catch (cause) {
      // 호출부가 void async IIFE라 던지면 unhandled rejection으로 effect가 통째로 죽는다 (§6.2)
      return reported(err('UNKNOWN', '알림 권한 상태를 확인하지 못했어요.', { cause, report: false }));
    }
  },

  async requestAndRegister(): Promise<Result<boolean>> {
    let status: string;
    try {
      ({ status } = await Notifications.requestPermissionsAsync());
    } catch (cause) {
      return reported(err('UNKNOWN', '알림 권한을 요청하지 못했어요.', { cause, report: false }));
    }
    if (status !== 'granted') return ok(false);
    try {
      const token = (await Notifications.getDevicePushTokenAsync()).data as string;
      const uid = await currentUserId();
      if (!uid.ok) return uid;
      const userId = uid.value;
      // upsert 먼저(토큰 0개 상태 방지) → 60일 미갱신 행만 정리.
      // 각 기기가 앱 실행 시 자기 행을 갱신하므로 멀티 디바이스 토큰은 보존된다 (Act-3 회귀 교정)
      const { error } = await supabase.from('push_tokens').upsert({
        user_id: userId,
        token,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        updated_at: new Date().toISOString(),
      });
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      const staleBefore = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString();
      await supabase
        .from('push_tokens')
        .delete()
        .eq('user_id', userId)
        .lt('updated_at', staleBefore);
      return ok(true);
    } catch (cause) {
      // 시뮬레이터 등 토큰 미지원 환경 — 조용히 실패 허용
      return reported(err('UNKNOWN', 'push token unavailable', { cause, report: false }));
    }
  },
};
