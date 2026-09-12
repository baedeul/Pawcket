// Application: 계측 — Design §10 태소노미. 기능 코드와 같은 PR에서 이벤트를 추가한다.
import PostHog from 'posthog-react-native';
import Constants from 'expo-constants';

export type AnalyticsEvent =
  | 'signup_started'
  | 'signup_completed'
  | 'age_gate_blocked'
  | 'consent_decided'
  | 'pet_created'
  | 'pet_memorialized'
  | 'routine_completed'
  | 'routine_undone'
  // 오프라인 큐 항목이 서버 도메인 오류로 폐기됨 (0038 날짜 창 계측, 2026-09-12)
  | 'queue_item_dropped'
  | 'guardian_invited'
  | 'guardian_joined'
  | 'post_created'
  | 'post_liked'
  | 'post_commented'
  | 'post_saved'
  | 'post_shared'
  | 'post_deleted'
  | 'post_edited'
  | 'routine_proof_posted'
  // 알림함 열람 (0035 — 종 아이콘 재배선)
  | 'notifications_opened'
  // 피드 게시물 노출 시청 (0036 — 시청 강등의 계측 축, 60%·800ms)
  | 'post_viewed'
  | 'active_animal_switched'
  | 'care_schedule_created'
  | 'report_submitted'
  | 'account_delete_started'
  | 'account_delete_completed'
  | 'push_opened'
  // v2.0 Animal SNS (Design v2.0 §10 — 관계 형성 퍼널)
  | 'follow_created'
  | 'follow_removed'
  | 'active_pet_switched'
  | 'challenge_joined'
  | 'short_uploaded'
  // 편집 화면 결과(트림·음소거·커버) — short_uploaded와 짝으로 발화 (2026-09-02)
  | 'short_edited'
  | 'short_viewed'
  // Act-4: 친구 초대 게임화 (FR-28)
  | 'invite_shared'
  | 'invite_claimed'
  // Act-5: 태소노미 v2 완결 (§10 — first_reaction_received·share_card_opened는 서버 발행)
  | 'challenge_post_created'
  | 'xp_granted'
  | 'badge_granted'
  | 'handle_check'
  // pawcket-care V1 (Design §5)
  | 'animal_profile_viewed'
  | 'animal_registered'
  | 'animal_candidate_labeled'
  | 'sighting_confirmed'
  | 'care_logged'
  | 'care_warning_shown'
  | 'care_team_joined'
  | 'care_reminder_set'
  | 'animal_alias_set'
  | 'animal_post_created'
  | 'info_edit_proposed'
  | 'info_edit_resolved';

let client: PostHog | null = null;

export function initAnalytics(): void {
  const key = process.env.EXPO_PUBLIC_POSTHOG_KEY;
  if (!key) return; // 로컬 개발에서는 미설정 허용
  // host를 열어 두는 이유는 계측 검증 때문이다. 태소노미가 "등록됐다"와 "실제로
  // 나간다"는 다른 이야기인데, 후자를 확인하려면 이벤트를 받아 볼 곳이 있어야 한다
  // (.maestro/analytics-capture.py — 로컬 수집기). 미설정이면 운영 호스트다.
  const host = process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';
  client = new PostHog(key, { host });
  // 공통 속성 (Design §10) — pet_id는 setAnalyticsPetId가 활성 펫 전환마다 갱신한다.
  // env는 preview/production 분리 축 — 같은 PostHog 프로젝트를 쓰되 이 속성으로 필터한다.
  void client.register({
    app_version: Constants.expoConfig?.version ?? 'unknown',
    locale: Intl.DateTimeFormat().resolvedOptions().locale ?? 'unknown',
    env: process.env.EXPO_PUBLIC_APP_ENV ?? 'development',
  });
}

/** 활성 펫 전환 시 공통 속성 pet_id 갱신 — null이면 속성 제거 (다두 오조작 분석용) */
export function setAnalyticsPetId(petId: string | null): void {
  if (!client) return;
  if (petId) void client.register({ pet_id: petId });
  else void client.unregister('pet_id');
}

export function track(
  event: AnalyticsEvent,
  properties?: Record<string, string | number | boolean | null>,
): void {
  client?.capture(event, properties ?? {});
}

export function identify(userId: string): void {
  client?.identify(userId);
}

export function resetAnalytics(): void {
  client?.reset();
}
