#!/usr/bin/env bash
# 기기에 설치된 앱의 저장된 로그인 세션만 지운다 (.maestro/README.md 참조)
#
# 왜 필요한가: reset-test-data.sql은 DB의 계정을 지우지만, 앱은 SQLite에 저장한
# 세션을 그대로 복원한다(lib/auth-storage.ts). 그러면 흐름 01이 로그인 화면 대신
# 프로필 화면에서 시작해 실패한다.
#
# clearState: true를 쓰지 않는 이유: dev-client의 저장된 개발 서버 주소까지 지워
# 앱 대신 런처가 뜬다(실행으로 확인). 그래서 인증 DB 파일만 골라서 지운다.
#
#   ./.maestro/reset-app-session.sh [bundle-id] [ios|android]
set -euo pipefail

BUNDLE_ID="${1:-app.pawcket.mobile}"
PLATFORM="${2:-ios}"

if [ "$PLATFORM" = "android" ]; then
  # run-as는 debuggable 빌드에서만 동작한다 — dev-client·debug APK가 여기 해당한다.
  removed=$(adb shell "run-as $BUNDLE_ID sh -c 'rm -f files/SQLite/pawcket-auth.db*; ls files/SQLite/ 2>/dev/null | grep -c pawcket-auth || true'" 2>/dev/null | tr -d '\r')
  if [ "${removed:-0}" = "0" ]; then
    echo "앱 세션 초기화 완료 (android)"
  else
    echo "⚠️ 세션 파일이 남아 있습니다 — run-as가 막혔는지 확인하세요" >&2
  fi
  exit 0
fi

# 앱이 떠 있으면 세션 파일을 지워도 프로세스가 쥔 DB가 되살아난다(2026-08-22 스위트 적색 원인:
# 사용자 확인용으로 띄워 둔 앱이 세션을 유지 → 흐름 01 OTP '인증 실패' 연쇄). 먼저 내린다.
xcrun simctl terminate booted "$BUNDLE_ID" 2>/dev/null || true
sleep 1
container=$(xcrun simctl get_app_container booted "$BUNDLE_ID" data 2>/dev/null || true)
if [ -z "$container" ]; then
  echo "앱이 부팅된 시뮬레이터에 설치돼 있지 않습니다: $BUNDLE_ID" >&2
  exit 1
fi

removed=0
while IFS= read -r f; do
  rm -f "$f"
  removed=$((removed + 1))
done < <(find "$container" -name 'pawcket-auth.db*' 2>/dev/null)

if [ "$removed" -gt 0 ]; then
  echo "앱 세션 초기화 완료 — 파일 ${removed}개 삭제"
else
  echo "지울 세션 없음 (이미 로그아웃 상태)"
fi
