// Application: 계측 — Design §10 태소노미. 기능 코드와 같은 PR에서 이벤트를 추가한다.
import PostHog from 'posthog-react-native';

export type AnalyticsEvent =
  | 'signup_started'
  | 'signup_completed'
  | 'age_gate_blocked'
  | 'consent_decided'
  | 'pet_created'
  | 'pet_memorialized'
  | 'routine_completed'
  | 'routine_undone'
  | 'guardian_invited'
  | 'guardian_joined'
  | 'post_created'
  | 'post_liked'
  | 'post_commented'
  | 'post_saved'
  | 'post_shared'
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
  | 'short_viewed';

let client: PostHog | null = null;

export function initAnalytics(): void {
  const key = process.env.EXPO_PUBLIC_POSTHOG_KEY;
  if (!key) return; // 로컬 개발에서는 미설정 허용
  client = new PostHog(key, { host: 'https://us.i.posthog.com' });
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
