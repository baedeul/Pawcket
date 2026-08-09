// Infrastructure: Supabase 클라이언트 싱글턴 (Design §9)
// 컴포넌트에서 직접 import 금지 — 서비스 계층 경유 (conventions.md)
import { createClient } from '@supabase/supabase-js';

import { authStorage } from './auth-storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error('EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY가 설정되지 않았습니다.');
}

export const supabase = createClient(url, anonKey, {
  auth: {
    // React Native에는 localStorage가 없다. storage를 주지 않으면 persistSession:true여도
    // 세션이 메모리에만 남아 앱을 껐다 켤 때마다 다시 로그인해야 한다 (E2E 실행 중 발견).
    // expo-sqlite 기반 — 이미 빌드에 포함된 모듈이라 재빌드 없이 적용된다.
    storage: authStorage,
    persistSession: true,
    autoRefreshToken: true,
    // RN에는 URL 기반 세션 복귀가 없다 (OAuth 딥링크는 별도 처리)
    detectSessionInUrl: false,
  },
});
