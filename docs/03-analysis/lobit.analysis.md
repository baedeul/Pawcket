# lobit Analysis Report

> **Analysis Type**: Gap Analysis (PDCA Check)
>
> **Project**: lobit
> **Version**: 0.1.0 (pre-release)
> **Analyst**: gap-detector agent (Claude) — 주요 판정은 메인 세션에서 코드 재확인
> **Date**: 2026-08-09 (v0.3 재산정)
> **Design Doc**: [lobit.design.md](../02-design/features/lobit.design.md)
> **Plan Doc**: [lobit.plan.md](../01-plan/features/lobit.plan.md)
> **Overall Match Rate**: **85.1%** (✅71 / ⚠️30 / ❌0, 101항목)
> **산정 이력**: 61.0% (v0.1) → 82.2% (v0.2) → **85.1% (v0.3)**

---

## 0. 총괄 Match Rate

| 카테고리 | 항목 수 | ✅ | ⚠️ | ❌ | v0.3 | v0.2 | 증감 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| A. §3 데이터 모델 (테이블·제약·트리거·RLS) | 22 | 21 | 1 | 0 | **97.7%** | 95.5% | ▲2.2 |
| B. §4 API (RPC 9 + EF 3 + 에러 규약) | 13 | 11 | 2 | 0 | **92.3%** | 88.5% | ▲3.8 |
| C. §5 화면 | 11 | 4 | 7 | 0 | **68.2%** | 68.2% | — |
| D. §6 에러 처리 | 7 | 5 | 2 | 0 | **85.7%** | 64.3% | ▲21.4 |
| E. §7 보안 체크리스트 | 7 | 6 | 1 | 0 | **92.9%** | 92.9% | — |
| F. §8 테스트 계획 | 11 | 5 | 6 | 0 | **72.7%** | 68.2% | ▲4.5 |
| G. §9 레이어 규칙 | 5 | 4 | 1 | 0 | **90.0%** | 90.0% | — |
| H. Plan FR-01~16 | 16 | 8 | 8 | 0 | **75.0%** | 75.0% | — |
| I. 컨벤션 | 9 | 7 | 2 | 0 | **88.9%** | 88.9% | — |
| **전체** | **101** | **71** | **30** | **0** | **85.1%** | 82.2% | ▲2.9 |

산식은 v0.1부터 동일: `(✅ + ⚠️×0.5) / 전체` = 86.0 / 101.

> **핵심 변화는 +2.9%p가 아니라 ❌ 2건 → 0건이다.**
> 남은 30건은 전부 ⚠️(부분 충족)이고, 성격은 "설계 미구현"이 아니라
> **마감·배선·운영 설정·외부 계정 대기**다.

> **재산정 중 오탐 1건을 걷어냈다.** gap-detector는 "0012의 `create or replace`가
> 0011이 회수한 `transfer_pet`의 PUBLIC 실행권을 복원했다"며 E를 85.7%로 낮췄으나,
> PostgreSQL의 `CREATE OR REPLACE FUNCTION`은 **기존 함수의 권한을 보존**한다.
> 로컬·원격 모두 `transfer_pet`의 `anon` EXECUTE는 `false`로 확인됐다.
> 권한이 기본값으로 생성되는 것은 신규 함수뿐이며, 그에 해당하는
> `tg_pet_guardians_delete_guard`는 0012에서 이미 회수했다.
> 따라서 E는 92.9%를 유지하고 총괄은 84.7%가 아니라 **85.1%**다.

---

## A. Design §3 데이터 모델 (97.7%)

마이그레이션 12개(0001~0012)로 23개 테이블, RLS 전면 적용, security definer RPC 경유 쓰기 구조 구현.
v0.2의 ⚠️ 2건 중 보호자 삭제 불변식이 `0012` 트리거로 해소됐다.

### ⚠️ 잔여 1건

| 항목 | 파일 | 내용 |
|---|---|---|
| 카운터 캐시 | `0003:99-108` ↔ `0003:164-166` | T1 즉시 숨김 시 `comment_count`가 감소하지 않음 |

---

## B. Design §4 API (92.3%)

RPC 9종 + Edge Function 3종. 에러 규약은 `result.ts:57-103`(RPC hint + EF 본문 두 경로).
v0.2의 `transfer_pet` 자기이관 갭이 `0012`로 해소됐다.

### ⚠️ 잔여 2건

| 항목 | 파일 | 내용 |
|---|---|---|
| media-ingest | design `:292` ↔ `feed-service.ts:100-105` | EF가 `post_media` 행을 만들지 않아 클라 2단계 처리(비원자적). 실패 시 미디어 없는 게시물과 고아 Storage 객체가 남고 보상 트랜잭션이 없다 |
| push-dispatch | `push-dispatch/index.ts:21-26` | FCM 실발송 TODO. `sent`가 후보 수만 세고 발송된 것처럼 반환한다 |

---

## C. Design §5 화면 (68.2%)

화면 5종 + CommentsModal 구현. 릴스·돌봄 탭은 `PlaceholderScreen`(게이트 2·3 범위이므로 갭 아님).

### ⚠️ 잔여 7건

연속 수행일(streak) 미구현 · 완료자 이름 카드 미표시 · 피드 페이지네이션 UI 미연결(서비스는 keyset 지원) ·
내 프로필 블록 부재 · 가족 멤버 목록 부재(초대가 링크 아닌 Alert 코드) ·
추모 프로필 뷰 부재(`TodayScreen.tsx:312`가 없는 화면을 안내)

> **신고 사유 노출은 해소됐다.** 종전 `FeedScreen`은 네이티브 Alert에 4종만 담아
> T1인 `location_exposed`·`poison_trap`에 도달할 수 없었다. Alert로는 10종+차단+취소를
> 담을 수 없어(iOS 목록 잘림, Android 3버튼 제한) 전용 모달
> `features/feed/components/ReportSheet.tsx`로 분리하고, 화면이 도메인의
> `REPORT_REASONS`만 순회하도록 바꿨다. T1 3종은 "동물의 안전이 걸린 신고 · 1시간 내 확인"
> 그룹으로 상단에 모았다. 재발 방지 단위 테스트 4건 추가(누락·중복·티어 정렬·T1 선두).

care_schedules 생성·편집 UI도 부재 — `careService.create` 호출자 0(FR-15, H에 계상).

---

## D. Design §6 에러 처리 (85.7%)

v0.2의 ❌ 1건(계정 삭제 재인증)이 해소돼 카테고리 최대 상승폭(▲21.4)을 기록했다.

### ⚠️ 잔여 2건

| 항목 | 파일 | 내용 |
|---|---|---|
| 큐 드롭 알림 | `routine-service.ts:124` | `onDrop` 미전달 — `offline-queue.ts:38,58`은 지원 |
| 재시도 백오프 | `offline-queue.ts:25-27`, `:56` | `backoffMs()` 호출자 0 — 지연 없이 최대 5회만 강제 |

해소: `codeFromErrorBody`(`result.ts:89-94`)가 EF 응답 `{error:{code,message}}`를 파싱하고,
`auth-service.ts:122-131`이 `FunctionsHttpError.context`를 duck-typing으로 읽는다.
`AUTH_REVERIFY`는 `USER_FACING`(`result.ts:51`)이라 Sentry를 오염시키지 않는다.
hint 매핑 누락 2건도 `SERVER_CODES`(`:61-72`) 통합으로 해소.

---

## E. Design §7 보안 체크리스트 (92.9%)

레이트리밋(`0010`) · blocks 양방향 필터(`0005:60-68`) · birthdate 잠금(`0001:231-234`) ·
시크릿 스캔(`ci.yml:25-27`) · EXIF 제거(`media-ingest:50-64`) · 권한 하드닝(`0009`·`0011`·`0012`) 충족.

### ⚠️ 잔여 1건

Supabase advisor CI 게이트가 `continue-on-error`(`ci.yml:59-61`) — 위반이 빌드를 막지 않음.

> `0012`가 `create or replace`로 `transfer_pet`을 재정의하면서 0011의 회수를 되돌렸다는
> 지적이 있었으나 **오탐**이다. PostgreSQL은 `CREATE OR REPLACE FUNCTION`에서 기존 권한을 보존한다.
> 로컬·원격 모두 `anon` EXECUTE = `false`로 확인. 신규 생성된 트리거 함수만 기본 PUBLIC 권한을
> 받으며, 이는 `0012:83`에서 `public, anon, authenticated` 전부 회수했다.

---

## F. Design §8 테스트 계획 (72.7%)

pgTAP **7파일 40 assertion**(v0.2 대비 +9), vitest **41 통과**/1 스킵, EXIF 통합 테스트가 CI에서 실제 실행
(`ci.yml:42-58`, `test -n "$TOKEN"`로 무음 skip 차단).

### ⚠️ 잔여 6건

| 항목 | 내용 |
|---|---|
| **Maestro E2E (부분)** | `.maestro/flows/` 5개 + `subflows/dev-client-ready.yaml` + `reset-test-data.sql` + README. 선택자는 전부 `id:` 기반. **시뮬레이터에서 실제 실행해 선택자·조작 메커니즘을 검증했고 그 과정에서 결함 2건을 찾아 고쳤다.** 다만 흐름 완주는 테스트 계정 대기. CI·npm 스크립트 미연결 |
| 동시성 테스트 | `02_routine_concurrency.test.sql` — "완료자 안내" assert 없음, 순차 시뮬레이션 |
| 추모 경계 | `0001:112` 7일 **초과** 거부 분기 무커버 |
| 신고 티어 | `report_tier_for`(SQL) ↔ `report-tiers.ts` 교차 검증 부재, T2 무검증 |
| 오프라인 재동기화 | 단위 테스트만 — 실기기 왕복 미검증 (Maestro 기내모드는 Android 전용) |
| **UI 테스트 0** | `.test.tsx` 없음. `vitest.config.ts` include가 `*.test.ts`만 매치. E2E가 의존하는 testID 40개를 검증하는 자동 테스트가 없다 |

`supabase/functions/*`는 `eslint.config.js:11`·`ci.yml:20` **양쪽 모두에서 제외**돼 Deno 체크 스텝이 없다.

---

## G. Design §9 레이어 규칙 (90.0%)

화면·컴포넌트의 supabase 직접 import **0건**. `eslint.config.js` + `ci.yml:21-22`로 강제.

### ⚠️ 잔여 1건

`import/order` 미강제 (eslint-plugin-import가 ESLint 10 미지원이라 보류). 위반 5건은 🔵.

---

## H. Plan FR-01~16 (75.0%)

### ⚠️ 잔여 8건

FR-01 소셜 로그인 3종 · FR-06 streak · FR-11 운영자 대시보드(`apps/admin` 부재 확인) ·
FR-14 푸시 실발송 · FR-15 care_schedules UI · 피드 페이지네이션 · 가족 멤버 관리 · 추모 프로필 뷰

---

## I. 컨벤션 (88.9%)

### ⚠️ 잔여 2건

Import 순서 위반 5건 · `App.tsx:7` 벤더 타입 직접 import

---

## 🔴 출시 차단 갭 (6건)

v0.2의 8건 중 3건이 해소되고, 신규 1건이 추가됐다.

| # | 갭 | 파일 | 상태 | 조치 |
|:--:|---|---|:--:|---|
| **9** | **환경 분리 (신규)** | `eas.json` · `apps/mobile/.env` · `scripts/preflight-release.mjs` | ⚠️ 부분 | **개발 경로는 해소.** development·development-simulator 프로파일과 로컬 `.env`를 로컬 Supabase 스택(`http://127.0.0.1:54321`)으로 전환했다. 번들에 원격 URL이 0회, 로컬 URL이 2회 포함되는 것으로 검증. preflight에 분리 검사를 추가해 개발↔출시 백엔드가 같아지면 실패한다(회귀 재현으로 확인). **preview도 전용 프로젝트로 분리 완료**(`yuowtahjkfzqhcgqluoi`, ap-northeast-2 서울 — 처리방침 기재와 일치). 4개 프로파일이 3개 백엔드(로컬 / preview / production)로 갈라졌고 preflight 경고도 해소. preview 프로젝트에 **스키마 12개 마이그레이션 + Edge Function 4종 적용 완료**(관리 API 경유, production과 테이블 23·함수 24·트리거 8·정책 34 일치, EF sha256 동일). 두 프로젝트 모두 Apple provider 활성화(`apple=true`, Client IDs `app.lobit.mobile`) |
| 4 | 루틴 알림 전 경로 미작동 | `push-dispatch/index.ts:21-26` FCM TODO / 마이그레이션 12개에 `cron.schedule` **0건** (`0010:91`의 "0011에 위임" 미이행) | ❌ | Firebase 대기 |
| 5 | E2E 흐름 미완주 | `.maestro/README.md` 검증 현황 | ⚠️ 부분 | **선택자·조작 메커니즘은 실행 검증 완료**(testID→resource-id 노출, RN Button 터치 대상 부착, assertVisible·tapOn·inputText·조건부 runFlow 동작). 실행으로 결함 2건 발견·수정(`clearState`가 dev-client 서버 주소 삭제, 콜드 스타트 런처 개입). **흐름 5개 완주는 Supabase Test OTP 테스트 계정 대기** |
| 6 | 소셜 로그인 | Apple 구현 완료 / Kakao·Google 미착수 | ⚠️ 부분 | **Apple 구현 완료** — `expo-apple-authentication` 도입, `auth-service.signInWithApple()`(identityToken → `signInWithIdToken`), 신규 EF `apple-token-exchange`(authorization code → refresh token 저장, preview 배포·대조 완료), 온보딩에 Apple 버튼(미지원 기기에서는 숨김, 시뮬레이터 실행으로 확인). **잔여**: Supabase 대시보드 Apple provider 활성화(현재 `apple:false`), 실기기 검증, Kakao(OIDC 키)·Google(google-services.json) |
| 7 | 계측 실수집 0건 | `eas.json` 전 프로파일 `EXPO_PUBLIC_POSTHOG_KEY` 부재 → `services/analytics.ts:30` 조기 반환 | ⚠️ 부분 | 키 발급 대기. preflight가 감지하나 빌드 경로 미연결이라 실질 게이트 아님 |
| 8 | crash-free 측정 불가 | `eas.json` 전 프로파일 `EXPO_PUBLIC_SENTRY_DSN` 부재 → `lib/sentry.ts:7` 조기 반환 | ⚠️ 부분 | 동일 |

### v0.2에서 해소된 3건

| # | 근거 |
|:--:|---|
| 1 계정 삭제 재인증 | `result.ts:89-103` + `auth-service.ts:103-131` + `ProfileScreen.tsx:162-174`. EF 응답 형태(`account-delete/index.ts:29`)와 정확히 일치. `signOut()` → `App.tsx:39-41` 리스너가 온보딩 복귀 |
| 2 transfer_pet 자기이관 | `0012:24-26`. `create or replace`가 `0005:114` 원본을 덮어써 실효. pgTAP `07` 회귀 |
| 3 마지막 owner 자기삭제 | `0012:45-79` 3분기 트리거. 계정 삭제 cascade는 승계로 흡수, 단독 pet은 `delete_sole_guardian_pets`가 선제거. pgTAP `05` 통과로 회귀 없음 확인 |

---

## 신규 발견 (101항목 밖 — v0.2와 비교 가능성 유지)

1. **🔴→⚠️ 환경 분리** — 위 #9. 개발 경로는 해소, preview↔production 공유만 잔존.
2. **🟡 `post_media` 실패 시 고아 게시물** — `feed-service.ts:93-97`이 post를 먼저 커밋하고 `:100-105`에서 media insert가 실패하면 에러만 반환. 미디어 없는 published 게시물과 고아 Storage 객체가 남는다.
3. **🟡 `resetAnalytics`(`services/analytics.ts:45`) 호출자 0** — 로그아웃·재로그인 후에도 PostHog 아이덴티티가 유지돼 공용 기기에서 사용자 간 이벤트가 섞인다.
4. **🟡 피드가 계측·접근성 사각지대** — `FeedScreen.tsx`·`CommentsModal.tsx`의 testID 0·accessibility 0. `♥`·`💬`·`☆`·`신고`가 전부 무라벨 글리프 버튼이고 Maestro 흐름도 없다.
5. **🟡 UI 테스트 0** — F 카테고리에 반영.
6. **🟡 `git show 7ce22fe:.env.example`에 실제 키 잔존** — 현재 파일에서는 제거됐으나 이력에 남아 있다. 회수 여부는 정책 판단.

---

## 접근성·계측 진척

- **testID 40개 / accessibility 22개.** 편중이 크다 — `OnboardingScreen` 17·15, `ProfileScreen` 14·2, `RoutineCard` 1·4, `TodayScreen` 3·0, `ConsentSettings` 3·1, **`FeedScreen`·`CommentsModal` 0·0**.
- `RoutineCard`는 `accessibilityRole="checkbox"` + `accessibilityState.checked`로 E2E가 상태를 텍스트 없이 읽을 수 있다.
- **태소노미 19/20 발행** — 미발행은 `push_opened` 하나이며, 알림 응답 리스너 자체가 없다(`push.ts`는 권한·토큰만).
- **공통 속성 `app_version`·`locale`·`pet_id` 여전히 0건** — `services/analytics.ts:34-39`가 properties를 그대로 전달하고 super properties를 등록하지 않는다. `report_submitted`에 `tier` 미부착(`feed-service.ts:218`).

---

## 🟡 QA 전 권장 (게이트 1 출시 전)

C·D·F 카테고리의 ⚠️ 항목 전체 + 아래.

`crypto.randomUUID()`가 try 밖 + 폴리필 미설치(`routine-service.ts:83`) · `report_submitted`에 `tier` 미부착(`feed-service.ts:218`) · `push_opened` 미발행(응답 리스너 없음) · 공통 속성 `app_version`·`locale`·`pet_id` 전부 미부착(`services/analytics.ts:34-39`) · 접근성 속성 0건(`accessibility*` 전 소스 무매치, Plan §3.2 NFR) · media-ingest가 모든 RPC 실패를 429로 매핑(`media-ingest/index.ts:38-40`)

---

## 🔵 이후 (Phase B / 백로그)

media-ingest 전 포맷 JPEG 강제로 PNG 투명도 손실(`media-ingest:64`) · Import 순서 위반 5건 · `FeedScreen.tsx:23` Storage URL 조립이 화면에 · memorial→active 시 전 루틴 무차별 재활성(`0002:86`) · zustand 의존성만 있고 사용처 0 · `.env.example:4-5`에 실제 프로젝트 URL·키 커밋 · `0011:52` 주석 부정확 · 온보딩 Welcome 단계·다두 등록 부재

---

## 이연 결정 (갭으로 계상하지 않음)

| 항목 | 확인 결과 |
|---|---|
| Realtime 이연 | `.channel(`/`realtime` 매치 0건, TanStack Query 폴링으로 대체 — 설계 확정과 일치 |
| i18n 이연 (한국어 단일) | i18n 라이브러리 0, 하드코딩 약 150~160건. 탭 route id까지 한글(`navigation.tsx:29-33,39,57-61`)이라 향후 분리 비용 있음 |
| `feed_events` 이연 | design `:246`에서 게이트 2 이연 확정 — 스키마·구현 모두 부재로 일치 |

> **전제 정정**: "Maestro E2E는 3플로우만"은 축소 이연으로 알려져 있었으나 실제로는 **0 파일**이다. 이연이 아니라 미착수로 판정해 F 카테고리 ❌로 계상했다.

---

## 61.0% → 82.2% 해소 내역 (v0.2 시점 기록)

### 이전 🔴 2건 — 둘 다 코드로 해소 확인

**A-1 `pet_guardians` 권한 상승 결함 → 해소.** `0005:10-11`에서 `guardians_insert_self_owner`·`pets_insert_auth`를 `drop`. 마이그레이션 전체에 `pets`·`pet_guardians` INSERT 정책이 0건이며, 쓰기는 `create_pet`(`0005:37`)·`accept_invite`(`0001:207-209`) security definer RPC만 경유한다. 회귀 테스트 신설 — `01_rls_guardians.test.sql`에 "B가 A의 pet에 자신을 owner로 삽입 시도 → 차단" 포함.

**C-1 루틴 생성 경로 전무 → 해소.** `create_pet`가 동일 트랜잭션에서 종별 기본 루틴 5종을 시드(`0005:40-52`). 진입 경로 2개 — `OnboardingScreen.tsx:224-234`, `ProfileScreen.tsx:165-171`.

### 그 외 해소

| 영역 | 이전 | 현재 근거 |
|---|:--:|---|
| `user_settings` 미생성 | ❌ | `0007:3` |
| `transfer_pet` 전무 | ❌ | `0005` 신설 (단, 🔴#2 잔존) |
| DB·통합 테스트 부재 | ❌ | pgTAP 6파일 31 assertion, EXIF 통합 테스트 CI 실행 |
| Sentry 초기화 0줄 | ❌ | `sentry.ts:5-9` + `App.tsx:36`, 전 서비스가 `reported()` 경유 (단, 🔴#8 잔존) |
| `routine_completed` 미발행 | ❌ | `routine-service.ts:107`·`:112` — 태소노미 18종 중 17종 발행 |
| 오프라인 큐 flush 호출자 0 | ⚠️ | `App.tsx:45,47`, `queue-singleton.ts:6-18` expo-sqlite 실배선 |
| 레이어 위반 3건 + ESLint 부재 | ❌ | supabase import 0건, `eslint.config.js` + CI 강제 |
| `toggleLike` 인자 역전 | 결함 | `FeedScreen.tsx:178` 단일 인자, `feed-service.ts:111-131` 서버 상태 조회 후 반전 |
| 자정 wrap-around | 결함 | `0005:101-104` `least(|d|, 86400-|d|)` |
| comments blocks 미필터 | ⚠️ | `0005:60-68` 양방향 필터 |
| Rate limit 전무 | ❌ | `0010` — 신고 10/h, 초대 5/24h, media-ingest 20/h |
| CI 전무 | ❌ | `ci.yml` 2잡 |
| 계정 삭제 재인증·Apple revoke TODO | ⚠️ | `account-delete:24-30`, `:82-126` 구현 (단, 🔴#1·#6로 실사용 미검증) |

상승분의 대부분은 A(84.1→95.5), F(18.2→68.2), G(50.0→90.0), C(40.9→68.2)에서 나왔다.

---

## 게이트 1 DoD 판정 (plan.md §4.1)

| DoD 항목 | v0.3 | v0.2 | 근거 |
|---|:--:|:--:|---|
| 2.1 In Scope 전체 구현 | ❌ | ❌ | 소셜 로그인·FCM+cron·care_schedules UI·i18n 기반·시드 콘텐츠 미충족 |
| crash-free 99.5% | ❌ | ❌ | DSN 미설정. preflight는 감지만 하고 빌드 경로에 연결돼 있지 않다 |
| 계정 삭제 스토어 심사 | ⚠️ | ⚠️ | **서버·클라 재인증 경로 코드 완성(개선).** 다만 Apple 로그인 부재로 revoke 미검증, 삭제 완결은 E2E 자동화 밖(취소 경로만) |
| EXIF 제거 QA | ✅ | ✅ | `media-ingest:50-64` + `ci.yml:42-58` 차단 게이트 |
| 이벤트 태소노미 가동 | ❌ | ❌ | 19/20 발행하나 키 부재로 실수집 0 |
| 법무 (24.3·24.4·24.7) | 미확인 | 미확인 | 코드 범위 밖. 법적 문서는 `lobit-legal.vercel.app`에 배포됐으나 법무 검토 전 DRAFT |
| 운영 인력·모더레이션 | ❌ | ❌ | `apps/` 하위는 `mobile` 단독 — `apps/admin` 부재 |
| 수명주기 상태 머신 QA | ✅ | ✅ | pgTAP `03`·`06` |

**판정: 게이트 1 출시 불가 — 충족 2 / 부분 1 / 미충족 4 / 미확인 1 (v0.2와 동일).**

DoD 판정이 v0.2에서 바뀌지 않은 점이 중요하다. Match Rate는 82.2%→85.1%로 올랐지만
**출시 가부를 가르는 항목은 하나도 넘지 못했다.** 남은 미충족 4건 중 3건이 외부 계정
(Firebase·Apple·PostHog/Sentry)에, 1건이 미착수 개발(`apps/admin`)에 묶여 있다.

§4.2 품질 기준 3/4 — 단위 테스트 ✅(41 통과), Lint·TS strict ✅(단 `supabase/functions`는
lint·typecheck 양쪽에서 제외), EAS Build는 시뮬레이터 프로파일만, 코호트 지표는 출시 후.

---

## 출시까지의 최단 경로

외부 의존 없이 지금 착수 가능한 순서다.

1. ~~**`eas.json` 환경 분리**~~ (신규 🔴#9) — **완료.** development 계열을 로컬 스택으로 전환하고 preflight에 회귀 검사 추가. preview↔production 분리는 유료 프로젝트 결정 대기
2. **Maestro 1회 실행** (🔴#5) — `development-simulator` 빌드가 이미 설치돼 있어 재빌드 불필요. #5를 ⚠️→✅로 올리는 유일한 경로. F 72.7%→81.8%, 총괄 약 86%
3. **preflight를 CI release 잡 또는 eas hook에 연결** — 감지 장치를 실제 게이트로
4. **신고 사유 10종 노출** — T1 2종(`location_exposed`·`poison_trap`)이 UI에서 도달 불가. 라벨은 이미 있어 배선만
5. **`resetAnalytics` 로그아웃 배선** · **`post_media` 보상 처리**

위 5건을 모두 처리해도 #4·#6이 외부 계정에 막혀 총괄은 **86~87%대**에 머문다.
**90% 게이트 도달에는 FCM+cron 또는 소셜 로그인 중 최소 하나가 필요하다.**

---

## 미확인 영역 (판정에서 제외)

- Maestro 실행 결과 — 흐름 5개 모두 실행 이력 0
- EAS 프로덕션 빌드 실행 이력 (시뮬레이터 프로파일만 FINISHED)
- 법무 진행(OQ-1·OQ-3), 시드 콘텐츠 운영 준비, 모더레이션 가이드라인
- `.env.example` 실키의 git 이력 회수 여부 — 정책 판단 영역

원격 DB에 `0012`가 적용됐는지는 **메인 세션에서 직접 조회해 확인**했다
(트리거 존재, 자기이관 가드·마지막 보호자 가드 반영, 트리거 함수 EXECUTE 회수, advisor ERROR 0).

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-08-07 | Initial gap analysis — Match Rate 61.0% (100항목) | gap-detector |
| 0.2 | 2026-08-09 | Act 사이클 6회 반영 재산정 — **82.2%** (101항목). 항목 재구성 + E2E 실체·cron 스케줄·계측 SDK 실배선 신규 점검. 🔴 8건 도출, 이전 🔴 2건 해소 확인. 기록돼 있던 90%는 과대 산정으로 정정 | gap-detector + 메인 세션 코드 재확인 |
| 0.3 | 2026-08-09 | 차단 갭 조치 반영 — **85.1%** (101항목). ❌ 2건 → 0건. 🔴 #1·#2·#3 해소, #5·#7·#8 부분. 신규 🔴 #9(환경 분리 없음) 도출. gap-detector의 "0012가 0011 하드닝을 되돌림" 지적은 오탐으로 확인해 제외(권한 재조회). 신고 사유 분모 4/8 → 4/10 정정 | gap-detector + 메인 세션 코드·DB 재확인 |
