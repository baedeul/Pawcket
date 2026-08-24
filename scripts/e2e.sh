#!/usr/bin/env bash
# Pawcket E2E 실행기 — 로컬과 CI가 같은 경로를 쓴다.
#
#   ./scripts/e2e.sh ios        # 흐름 01~05 (시뮬레이터)
#   ./scripts/e2e.sh android    # 흐름 01~06 (에뮬레이터, 06은 기내 모드 필요)
#
# 사전 조건과 배경은 .maestro/README.md를 볼 것. 요약하면:
#   - 앱이 기기에 설치돼 있고 dev-client라면 Metro가 떠 있어야 한다
#   - 로컬 Supabase 스택이 떠 있어야 한다
#   - Android는 Supabase URL이 10.0.2.2여야 한다 (.env.local)
#
# 흐름을 디렉터리째 넘기지 않고 하나씩 도는 이유: 순서가 보장되지 않는다.
# 흐름 02~06은 흐름 01이 만든 세션을 이어 쓴다.
#
# E2E_PLATFORM은 흐름이 플랫폼별 매처를 고르는 데 쓴다 (subflows/assert-*.yaml).
# iOS와 Android는 Maestro가 상태를 싣는 속성이 달라 같은 assertion을 쓸 수 없다.
set -euo pipefail

PLATFORM="${1:-ios}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

APP_ID="${MAESTRO_APP_ID:-app.pawcket.mobile}"
EMAIL="${E2E_EMAIL:-e2e@pawcket.test}"
HANDLE="${E2E_HANDLE:-e2etester}"
PET_NAME="${E2E_PET_NAME:-테스트견}"
OTP_PORT="${E2E_OTP_PORT:-8474}"

case "$PLATFORM" in
  ios)
    FLOWS=(01-onboarding-signup 02-routine-complete-undo 03-consent-toggle
           04-account-delete-guard 05-family-invite
           07-follow 08-challenge 09-shorts
           10-care-discover 11-care-register 12-care-register-new
           13-care-wiki 14-care-alias 15-profile-edit 16-notification-inbox)
    DEV_SERVER="${E2E_DEV_SERVER:-http://localhost:8081}"
    ;;
  android)
    FLOWS=(01-onboarding-signup 02-routine-complete-undo 03-consent-toggle
           04-account-delete-guard 05-family-invite 06-offline-resync-android)
    DEV_SERVER="${E2E_DEV_SERVER:-http://10.0.2.2:8082}"
    ;;
  *)
    echo "사용법: $0 <ios|android>" >&2
    exit 2
    ;;
esac

# 부분 실행: E2E_FLOWS="01-onboarding-signup 02-routine-complete-undo" ./scripts/e2e.sh ios
if [ -n "${E2E_FLOWS:-}" ]; then
  read -r -a FLOWS <<< "$E2E_FLOWS"
fi

# ── DB 초기화 ────────────────────────────────────────────────────────────────
# psql이 있으면 DATABASE_URL로, 없으면 로컬 스택 컨테이너로 붙는다.
# CI는 프로젝트마다 컨테이너 이름이 달라 docker exec에 기댈 수 없다.
run_sql_file() {
  if [ -n "${DATABASE_URL:-}" ] && command -v psql >/dev/null 2>&1; then
    psql "$DATABASE_URL" -v email="$EMAIL" -q -f "$1"
  else
    docker exec -i "${SUPABASE_DB_CONTAINER:-supabase_db_pawcket}" \
      psql -U postgres -d postgres -v email="$EMAIL" -q < "$1"
  fi
}

echo "▶ 테스트 데이터 초기화"
run_sql_file .maestro/reset-test-data.sql

echo "▶ 앱 세션 초기화"
./.maestro/reset-app-session.sh "$APP_ID" "$PLATFORM" || true

# ── 시뮬레이터 위치 (흐름 10·11) ──────────────────────────────────────────────
# 길동물 시드는 서울시청 반경 500m 안에 있다. 기기 위치가 다른 곳이면 후보 조회가
# 빈 결과를 내고 흐름이 "지도는 떴는데 카드가 없다"로 실패한다.
# OS 권한은 미리 준다 — 시스템 다이얼로그는 앱 UI가 아니라 Maestro가 다루기 까다롭다.
# 법정 동의 시트는 앱 화면이므로 흐름이 직접 통과한다(PRD v2.1 §12.1의 순서 검증).
if [ "$PLATFORM" = "ios" ]; then
  echo "▶ 시뮬레이터 위치 설정 (흐름 10·11)"
  xcrun simctl privacy booted grant location "$APP_ID" 2>/dev/null || true
  xcrun simctl location booted set 37.5665,126.9780 2>/dev/null || true
fi

# ── OTP 서버 ─────────────────────────────────────────────────────────────────
OTP_PID=""
if curl -s -m 3 "http://127.0.0.1:${OTP_PORT}/health" >/dev/null 2>&1; then
  echo "▶ OTP 서버 재사용 (:${OTP_PORT})"
else
  echo "▶ OTP 서버 기동 (:${OTP_PORT})"
  python3 .maestro/otp-server.py >/tmp/pawcket-otp.log 2>&1 &
  OTP_PID=$!
  for _ in $(seq 1 20); do
    curl -s -m 2 "http://127.0.0.1:${OTP_PORT}/health" >/dev/null 2>&1 && break
    sleep 1
  done
fi
cleanup() { [ -n "$OTP_PID" ] && kill "$OTP_PID" 2>/dev/null || true; }
trap cleanup EXIT

# ── 흐름 실행 ────────────────────────────────────────────────────────────────
failed=()
for flow in "${FLOWS[@]}"; do
  echo "▶ $flow"
  if maestro test --platform "$PLATFORM" ".maestro/flows/${flow}.yaml" \
      -e MAESTRO_APP_ID="$APP_ID" \
      -e E2E_EMAIL="$EMAIL" \
      -e E2E_HANDLE="$HANDLE" \
      -e E2E_PET_NAME="$PET_NAME" \
      -e E2E_DEV_SERVER="$DEV_SERVER" \
      -e E2E_PLATFORM="$PLATFORM"; then
    echo "  ✅ $flow"
  else
    echo "  ❌ $flow"
    failed+=("$flow")
  fi
done

echo "────────────────────────────────"
if [ ${#failed[@]} -eq 0 ]; then
  echo "✅ ${PLATFORM}: ${#FLOWS[@]}개 흐름 전부 통과"
else
  echo "❌ ${PLATFORM}: 실패 ${failed[*]}"
  exit 1
fi
