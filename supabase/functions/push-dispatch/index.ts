// Edge Function: push-dispatch — 루틴 리마인더 발송 (Design §4, pg_cron이 5분 간격 호출)
// memorial pets 제외는 스키마가 보장한다: 상태 전환 트리거가 notification_schedules.active를 끈다 (0002).
// 인증: verify_jwt 비활성 대신 CRON_SECRET 헤더로 자체 검증 (cron 전용).
import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async (req) => {
  // cron 전용: service role 시크릿 헤더 검증
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) {
    return new Response('forbidden', { status: 403 });
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  // 현재 시각 ±5분 창의 활성 스케줄 (타임존은 profiles.timezone 기준으로 서버 계산)
  const { data: due, error } = await admin.rpc('due_notifications', { p_window_minutes: 5 });
  if (error) return new Response(error.message, { status: 500 });

  // TODO(게이트 1 출시 전): FCM HTTP v1 / APNs 발송 연동 (env: FCM_SERVICE_ACCOUNT)
  // 현재는 발송 대상 산출까지만 구현 — 실제 발송은 FCM 프로젝트 생성 후 연결.
  // 응답은 정직하게: 실제로 보낸 건 없으므로 sent=0, 대상 수는 would_send로 따로 보고한다
  // (이전엔 로그만 찍고 sent를 올려 모니터링이 "발송 정상"으로 읽었다 — 외부 점검 #18).
  let wouldSend = 0;
  for (const n of due ?? []) {
    console.log('would send push', n);
    wouldSend += 1;
  }
  return new Response(JSON.stringify({ data: { sent: 0, would_send: wouldSend } }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
