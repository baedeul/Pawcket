#!/usr/bin/env bash
# Edge Function 통합 테스트 실행기 — 로컬과 CI가 같은 경로를 쓴다 (Act-1, 🔴#1·#2)
#
# 사전 조건: 로컬 스택(supabase start) + 함수 서빙(supabase functions serve).
# 하는 일: 테스트 사용자·펫·게시물을 준비해 JWT를 뽑고, EXIF·video-ingest·og-card
# 통합 테스트(vitest)를 실행한다.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

STATUS=$(supabase status --output json)
API_URL=$(echo "$STATUS" | jq -r '.API_URL')
ANON_KEY=$(echo "$STATUS" | jq -r '.ANON_KEY')
SERVICE_KEY=$(echo "$STATUS" | jq -r '.SERVICE_ROLE_KEY')

EMAIL="fn-itest@pawcket.test"
PASSWORD="itest-password-1"
HANDLE="og_test_pet"

# 1) 테스트 사용자 (admin API — 이미 있으면 무시)
curl -s -X POST "$API_URL/auth/v1/admin/users" \
  -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"email_confirm\":true}" >/dev/null

# 2) 로그인 → JWT
TOKEN=$(curl -s -X POST "$API_URL/auth/v1/token?grant_type=password" \
  -H "apikey: $ANON_KEY" -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | jq -r '.access_token')
if [ -z "$TOKEN" ] || [ "$TOKEN" = "null" ]; then
  echo "❌ 테스트 사용자 로그인 실패" >&2
  exit 1
fi

# 3) og-card용 펫 (HANDLE_TAKEN이면 기존 것 재사용)
curl -s -X POST "$API_URL/rest/v1/rpc/create_pet" \
  -H "apikey: $ANON_KEY" -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"p_name\":\"오지테스트\",\"p_species\":\"dog\",\"p_handle\":\"$HANDLE\"}" >/dev/null || true

PET_ID=$(curl -s "$API_URL/rest/v1/pet_public_profiles?handle=eq.$HANDLE&select=id" \
  -H "apikey: $ANON_KEY" -H "Authorization: Bearer $TOKEN" | jq -r '.[0].id // empty')

# 4) og-card /p/{id}용 게시물 (펫이 내 것일 때만 성공 — 실패해도 해당 테스트는 조건부 skip)
POST_ID=""
if [ -n "$PET_ID" ]; then
  USER_ID=$(curl -s "$API_URL/auth/v1/user" \
    -H "apikey: $ANON_KEY" -H "Authorization: Bearer $TOKEN" | jq -r '.id')
  POST_ID=$(curl -s -X POST "$API_URL/rest/v1/posts?select=id" \
    -H "apikey: $ANON_KEY" -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" -H "Prefer: return=representation" \
    -d "{\"actor_user_id\":\"$USER_ID\",\"author_pet_id\":\"$PET_ID\",\"body\":\"og 통합 테스트\"}" \
    | jq -r '.[0].id // empty')
fi

# 반복 실행 대비: 테스트가 소진한 rate limit 쿼터 초기화 (video_ingest 5/h 등)
docker exec -i "${SUPABASE_DB_CONTAINER:-supabase_db_pawcket}" \
  psql -U postgres -q -c \
  "delete from rate_limit_events where action in ('video_ingest','media_ingest','handle_check');" \
  2>/dev/null || true

# storage-api 가용 여부 — 없으면 저장 성공 케이스는 skip (검증 케이스는 전부 실행)
STORAGE_AVAILABLE=0
if docker ps --format '{{.Names}} {{.Status}}' | grep -q "storage.*healthy"; then
  STORAGE_AVAILABLE=1
fi

echo "▶ 통합 테스트 실행 (EXIF + video-ingest + og-card, storage=$STORAGE_AVAILABLE)"
STORAGE_AVAILABLE="$STORAGE_AVAILABLE" \
MEDIA_INGEST_URL="$API_URL/functions/v1/media-ingest" \
MEDIA_INGEST_TOKEN="$TOKEN" \
SUPABASE_URL="$API_URL" \
FUNCTIONS_URL="$API_URL/functions/v1" \
E2E_OG_HANDLE="$HANDLE" \
E2E_OG_POST_ID="$POST_ID" \
npx vitest run \
  apps/mobile/src/lib/__tests__/media-ingest-exif.integration.test.ts \
  apps/mobile/src/lib/__tests__/video-og.integration.test.ts
