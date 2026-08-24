// Application: 활동 알림함 서비스 (0035 — like·comment·follow·invite_accepted)
//
// 규약 (Design §9): Result 반환·throw 금지, 화면은 supabase를 직접 만지지 않는다.
// 계정 축(수신자 = auth.uid())이라 petId 인자가 없다 — RLS가 수신자·차단 필터를 강제한다.
//
// ⚠️ actor 표시는 반드시 2단계 조회다: pets는 RLS가 보호자 전용이라 embed하면 남의 펫이
// null로 오고, pet_public_profiles는 뷰라 FK 힌트 embed가 안 된다 — .in('id', …) 후 병합
// (care-service listNearby와 같은 패턴).
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';

export const PAGE_SIZE = 20;

export type NotificationCategory = 'like' | 'comment' | 'follow' | 'invite_accepted';

export interface NotificationPet {
  id: string;
  handle: string;
  name: string;
  avatar_path: string | null;
}

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  actor_pet: NotificationPet | null; // 삭제된 프로필이면 null
  target_pet: NotificationPet | null;
  post_id: string | null;
  body_preview: string | null;
  created_at: string;
  read_at: string | null;
}

interface NotificationRow {
  id: string;
  category: NotificationCategory;
  actor_pet_id: string | null;
  target_pet_id: string | null;
  post_id: string | null;
  body_preview: string | null;
  created_at: string;
  read_at: string | null;
}

export const notificationService = {
  /** 알림 목록 — created_at keyset 페이지네이션. before 미지정 시 첫 페이지. */
  async list(before?: string): Promise<Result<NotificationItem[]>> {
    let query = supabase
      .from('notifications')
      .select('id, category, actor_pet_id, target_pet_id, post_id, body_preview, created_at, read_at')
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);
    if (before) query = query.lt('created_at', before);
    const { data, error } = await query;
    if (error) return reported(err('NETWORK', error.message, { cause: error }));

    const rows = (data ?? []) as NotificationRow[];
    const petIds = [
      ...new Set(
        rows.flatMap((r) => [r.actor_pet_id, r.target_pet_id]).filter((v): v is string => v != null),
      ),
    ];
    const petMap = new Map<string, NotificationPet>();
    if (petIds.length > 0) {
      const { data: pets, error: petError } = await supabase
        .from('pet_public_profiles')
        .select('id, handle, name, avatar_path')
        .in('id', petIds);
      if (petError) return reported(err('NETWORK', petError.message, { cause: petError }));
      for (const p of (pets ?? []) as NotificationPet[]) petMap.set(p.id, p);
    }

    return ok(
      rows.map((r) => ({
        id: r.id,
        category: r.category,
        actor_pet: r.actor_pet_id ? (petMap.get(r.actor_pet_id) ?? null) : null,
        target_pet: r.target_pet_id ? (petMap.get(r.target_pet_id) ?? null) : null,
        post_id: r.post_id,
        body_preview: r.body_preview,
        created_at: r.created_at,
        read_at: r.read_at,
      })),
    );
  },

  /** 종 배지 — 미읽음 수. RLS가 수신자·차단 필터를 목록과 동일하게 적용한다. */
  async unreadCount(): Promise<Result<number>> {
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .is('read_at', null);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(count ?? 0);
  },

  /**
   * 읽음 처리 — before(화면이 본 최신 행의 created_at)까지만.
   * 세션 중 도착한 아직 안 본 알림을 실수로 읽음 처리하지 않는다 (0035 RPC 계약).
   */
  async markAllRead(before: string): Promise<Result<void>> {
    const { error } = await supabase.rpc('mark_notifications_read', { p_before: before });
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    track('notifications_opened');
    return ok(undefined);
  },
};
