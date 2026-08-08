# lobit Analysis Report

> **Analysis Type**: Gap Analysis (PDCA Check)
>
> **Project**: lobit
> **Version**: 0.1.0 (pre-release)
> **Analyst**: gap-detector agent (Claude) — 주요 판정은 메인 세션에서 코드 재확인
> **Date**: 2026-08-09 (재산정)
> **Design Doc**: [lobit.design.md](../02-design/features/lobit.design.md)
> **Plan Doc**: [lobit.plan.md](../01-plan/features/lobit.plan.md)
> **Overall Match Rate**: **82.2%** (✅67 / ⚠️32 / ❌2, 101항목)
> **이전 산정**: 61.0% (2026-08-07, 100항목)

---

## 0. 총괄 Match Rate

| 카테고리 | 항목 수 | ✅ | ⚠️ | ❌ | Match Rate | 이전 | 상태 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| A. §3 데이터 모델 (테이블·제약·트리거·RLS) | 22 | 20 | 2 | 0 | **95.5%** | 84.1% | ✅ |
| B. §4 API (RPC 9 + EF 3 + 에러 규약) | 13 | 10 | 3 | 0 | **88.5%** | 66.7% | ✅ |
| C. §5 화면 | 11 | 4 | 7 | 0 | **68.2%** | 40.9% | ⚠️ |
| D. §6 에러 처리 | 7 | 3 | 3 | 1 | **64.3%** | 57.1% | ⚠️ |
| E. §7 보안 체크리스트 | 7 | 6 | 1 | 0 | **92.9%** | 57.1% | ✅ |
| F. §8 테스트 계획 | 11 | 5 | 5 | 1 | **68.2%** | 18.2% | ⚠️ |
| G. §9 레이어 규칙 | 5 | 4 | 1 | 0 | **90.0%** | 50.0% | ✅ |
| H. Plan FR-01~16 | 16 | 8 | 8 | 0 | **75.0%** | 62.5% | ⚠️ |
| I. 컨벤션 | 9 | 7 | 2 | 0 | **88.9%** | 83.3% | ✅ |
| **전체** | **101** | **67** | **32** | **2** | **82.2%** | 61.0% | ⚠️ |

산식은 이전과 동일: `(✅ + ⚠️×0.5) / 전체` = 83.0 / 101.

> **핵심 판단**: 백엔드(A 95.5% / E 92.9%)는 설계를 충실히 구현했고, 18%에 머물던 테스트가 68%까지 올라왔다.
> 남은 점수는 **UI 완성도(C)·에러 계약 마감(D)·E2E 공백(F)** 에 집중된다. 갭의 성격이 "설계 미구현"에서 **"마감·배선·운영 설정"** 으로 이동했다.

> **90% 기록과의 차이**: `.bkit-memory.json`에는 Act 사이클 6회 후 90%로 기록돼 있었으나, 본 재산정은 항목을 101개로 재구성하고
> 이전에 점검하지 않았던 영역(E2E 실체, cron 스케줄, 계측 SDK 실배선)을 포함했다. 아래 🔴 8건은 메인 세션에서 코드를 직접 열어 재확인한 것으로,
> 90%는 **과대 산정**이었다고 판단한다.

---

## A. Design §3 데이터 모델 (95.5%)

마이그레이션 11개(0001~0011)로 23개 테이블, RLS 전면 적용, security definer RPC 경유 쓰기 구조가 설계대로 구현됐다.

### ⚠️ 잔여 2건

| 항목 | 파일 | 내용 |
|---|---|---|
| 카운터 캐시 | `0003:99-108` ↔ `0003:164-166` | T1 즉시 숨김 시 `comment_count`가 감소하지 않음 |
| 보호자 삭제 | `0001:261-262` | `guardians_delete_self`가 마지막 owner의 자기삭제를 허용 (pet_guardians 트리거 0건) |

---

## B. Design §4 API (88.5%)

RPC 9종 + Edge Function 3종 구현. 에러 규약(`hint` → `AppErrorCode`)은 `result.ts:57-70`에 존재.

### ⚠️ 잔여 3건

| 항목 | 파일 | 내용 |
|---|---|---|
| `transfer_pet` | `0005` 함수 본문 | 자기이관 가드 부재 — 상세는 🔴 #2 |
| media-ingest | design `:292` ↔ `feed-service.ts:101-104` | EF가 `post_media` 행을 만들지 않아 클라 2단계 처리(비원자적) |
| push-dispatch | `push-dispatch/index.ts:22` | FCM 실발송 TODO |

---

## C. Design §5 화면 (68.2%)

화면 5종(Onboarding·Today·Feed·Profile·ConsentSettings) + CommentsModal 구현. 릴스·돌봄 탭은 `PlaceholderScreen`(게이트 2·3 범위이므로 갭 아님).

### ⚠️ 잔여 7건

연속 수행일(streak) 미구현 · 완료자 이름 카드 미표시 · 피드 페이지네이션 UI 미연결(서비스는 keyset 지원) · 신고 사유 4/8만 노출 · 내 프로필 블록 부재 · 가족 멤버 목록 부재(초대가 링크 아닌 Alert 코드) · 추모 프로필 뷰 부재(`TodayScreen.tsx:312`가 없는 화면을 안내)

care_schedules 생성·편집 UI도 부재 — `careService.create` 호출자 0(FR-15, H에 계상).

---

## D. Design §6 에러 처리 (64.3%)

### ❌ 1건 / ⚠️ 3건

| 심각도 | 항목 | 파일 | 내용 |
|:--:|---|---|---|
| ❌ | 계정 삭제 재인증 | `auth-service.ts:88-96` | 상세는 🔴 #1 |
| ⚠️ | 큐 드롭 알림 | `routine-service.ts:124` | `onDrop` 미전달 — `offline-queue.ts:38,58`은 지원 |
| ⚠️ | 재시도 백오프 | `offline-queue.ts:25-27`, `:56` | `backoffMs()` 호출자 0 — 지연 없이 최대 5회만 강제 |
| ⚠️ | hint 매핑 누락 | `result.ts:59-68` | `DUPLICATE_SLOT`·`MEDIA_REJECTED`가 `known` 배열에 없어 `UNKNOWN`으로 강등 |

---

## E. Design §7 보안 체크리스트 (92.9%)

레이트리밋(`0010`) · blocks 양방향 필터(`0005:60-68`) · birthdate 잠금(`0001:231-234`) · 시크릿 스캔(`ci.yml:25-27`) · EXIF 제거(`media-ingest:50-64`) · 권한 하드닝(`0009`·`0011`) 충족.

### ⚠️ 잔여 1건

Supabase advisor CI 게이트가 `continue-on-error`(`ci.yml:59-61`) — 위반이 빌드를 막지 않음.

---

## F. Design §8 테스트 계획 (68.2%)

pgTAP 6파일 31 assertion, vitest 34 통과/1 스킵, EXIF 통합 테스트가 CI에서 실제 실행(`ci.yml:42-58`, `test -n "$TOKEN"`로 무음 skip 차단).

### ❌ 1건 / ⚠️ 5건

| 심각도 | 항목 | 내용 |
|:--:|---|---|
| ❌ | Maestro E2E | `.maestro/` 디렉터리·flow YAML **0개**. design `:375`에 계획만 존재 |
| ⚠️ | 동시성 테스트 | `02_routine_concurrency.test.sql` — "완료자 안내" assert 없음, 순차 시뮬레이션 |
| ⚠️ | 추모 경계 | `0001:112` 7일 **초과** 거부 분기 무커버 |
| ⚠️ | 신고 티어 | `report_tier_for`(SQL) ↔ `report-tiers.ts` 교차 검증 부재, T2 5종 무검증 |
| ⚠️ | 오프라인 재동기화 | 단위 테스트만 — 실기기 왕복 미검증 |
| ⚠️ | EF 커버리지 | `supabase/functions/*`가 CI 타입체크·린트 대상 밖(`ci.yml:20,22`) |

> E2E 공백이 중요한 이유: 동시성·오프라인 재동기화·계정삭제 재로그인 3종은 pgTAP이 **구조적으로 덮을 수 없는** 영역이다.

---

## G. Design §9 레이어 규칙 (90.0%)

화면·컴포넌트의 supabase 직접 import **0건**. `eslint.config.js` 신설 + `ci.yml:21-22`로 강제.

### ⚠️ 잔여 1건

`import/order` 미강제(`eslint.config.js` — eslint-plugin-import가 ESLint 10 미지원이라 보류). 위반 5건은 🔵로 분류.

---

## H. Plan FR-01~16 (75.0%)

### ⚠️ 잔여 8건

FR-01 소셜 로그인 3종 · FR-06 streak · FR-11 운영자 대시보드(`apps/admin` 부재) · FR-14 푸시 실발송 · FR-15 care_schedules UI · 피드 페이지네이션 · 가족 멤버 관리 · 추모 프로필 뷰

---

## I. 컨벤션 (88.9%)

### ⚠️ 잔여 2건

Import 순서 위반 5건 · `App.tsx:7` 벤더 타입 직접 import

---

## 🔴 출시 차단 갭 (8건)

게이트 1 출시 전 반드시 해소해야 하는 항목. #1~#3은 메인 세션에서 코드를 직접 열어 재확인했다.

| # | 갭 | 파일 | 확인된 동작 | 설계 근거 |
|:--:|---|---|---|---|
| 1 | **계정 삭제 재인증 미동작** | `auth-service.ts:88-96` | `deleteAccount`가 `functions.invoke` 오류를 전부 `err('UNKNOWN')`으로 매핑. EF는 10분 초과 로그인을 401로 거부(`account-delete/index.ts:24-30`)하는데 사용자에게는 "알 수 없는 오류"만 표시돼 **재로그인 유도가 되지 않는다**. `AUTH_REVERIFY` 코드는 `result.ts:12`에 정의돼 있으나 `codeFromRpcHint`는 RPC hint 전용이라 EF HTTP 오류를 타지 않음 | design §6.1 `:336` |
| 2 | **`transfer_pet` 자기이관 → owner 0명** | `0005` 함수 본문 | `p_to_user = auth.uid()`로 호출하면 두 검사(owner 여부, 대상이 guardian인지)를 모두 통과한 뒤 `role='owner'` → 곧바로 `role='family'`로 덮어써 **소유자가 사라진다**. 클라 복구 경로 없음 | design `:288` |
| 3 | **마지막 owner 자기삭제 → 고아 pet** | `0001:261-262` | `guardians_delete_self`가 `user_id = auth.uid()`만 검사. pet_guardians 트리거 **0건**이라 마지막 owner도 자신을 삭제할 수 있다 | design §3.4 `:266` |
| 4 | **루틴 알림 전 경로 미작동** | `push-dispatch/index.ts:22-24` | FCM 발송 TODO + 마이그레이션 11개에 `cron.schedule` **0건**. `due_notifications` RPC는 완비돼 있으나 호출자가 없다 | design `:294`, FR-14 |
| 5 | **E2E 0건** | `.maestro/` 부재 | pgTAP이 못 덮는 동시성·오프라인 재동기화·계정삭제 재로그인 3종 미검증 | design §8.1 `:375` |
| 6 | **소셜 로그인 부재** | `OnboardingScreen.tsx:63`, `auth-service.ts:49` | Apple 로그인이 없어 `revokeAppleToken`(`account-delete:82-126`)이 실사용 경로에서 한 번도 실행되지 않음 | FR-01, PRD 24.3 |
| 7 | **계측 실수집 0건** | `services/analytics.ts:28-32` | `initAnalytics`가 키 없으면 조기 반환하고 `track`은 `client?.capture`라 무음 no-op. `eas.json` 4개 프로파일 어디에도 `EXPO_PUBLIC_POSTHOG_KEY`가 없어 **프로덕션 빌드에서도 수집되지 않는다** | DoD "이벤트 태소노미 가동" |
| 8 | **crash-free 측정 불가** | `sentry.ts:7` | 동일 구조. `eas.json`에 `EXPO_PUBLIC_SENTRY_DSN` 부재(`SENTRY_DISABLE_AUTO_UPLOAD`만 존재) | DoD "crash-free 99.5%" |

### 조치 경과 (2026-08-09, v0.2 산정 이후)

다음 재산정에 반영할 것. **재산정 시 #5는 부분 완료로만 계상한다** — 흐름은 작성됐으나 실기기 실행 이력이 없다.

| # | 상태 | 근거 |
|:--:|---|---|
| 1 | ✅ 해소 | `result.ts`에 `codeFromErrorBody` 추가, `auth-service.ts` deleteAccount가 EF 응답 본문 파싱, `ProfileScreen.tsx:154`에서 재로그인 경로 연결. vitest 41 통과 |
| 2 | ✅ 해소 | `0012_guardian_invariants.sql` 자기이관 가드. pgTAP `07`에서 회귀 검증. 원격 반영 완료 |
| 3 | ✅ 해소 | `0012` 삭제 가드 트리거 — 남은 보호자 있으면 owner 승계, 없으면 거부. 계정 삭제 cascade 경로 유지 확인(pgTAP `05` 통과). 원격 반영 완료 |
| 5 | ⚠️ 부분 | `.maestro/flows/*` 5개 흐름 + `reset-test-data.sql` + README 작성. **실기기 미검증** — dev-client 빌드 부재. 오프라인 재동기화·동시성은 자동화 범위 밖으로 명시 |
| 7·8 | ⚠️ 부분 | 키 자체는 외부 발급 대기. `scripts/preflight-release.mjs`로 출시 프로파일에 키가 없으면 빌드 전 실패하도록 감지 장치 추가 (조용한 no-op → 명시적 실패) |
| 4·6 | ❌ 미착수 | Firebase / Apple Developer·Kakao OIDC 대기 |

부수 효과로 🟡 `codeFromRpcHint` 누락 2건(`DUPLICATE_SLOT`·`MEDIA_REJECTED`)이 해소됐고,
E2E 대상 요소에 `accessibilityRole`·`accessibilityState`·`accessibilityLabel`이 추가돼
🟡 "접근성 속성 0건"이 일부 완화됐다(전 화면 적용은 아님).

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

## 61.0% → 82.2% 해소 내역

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

| DoD 항목 | 판정 | 근거 |
|---|:--:|---|
| 2.1 In Scope 기능 전체 구현 | ❌ | 소셜 로그인 3종, FCM 실발송+cron, care_schedules UI 미충족 |
| crash-free 99.5% (베타 측정) | ❌ | Sentry DSN 미설정 → 측정 불가 (🔴#8) |
| 계정 삭제 스토어 심사 통과 | ⚠️ | 서버 기능 완비이나 🔴#1로 실사용 삭제 대부분 실패, Apple 로그인 부재로 revoke 미검증 |
| EXIF 제거 파이프라인 QA 통과 | ✅ | `media-ingest:50-64` + CI 차단 게이트 + 픽스처 자체검증 |
| 이벤트 태소노미 가동 | ❌ | 코드는 17/18 발행하나 POSTHOG_KEY 미설정으로 실수집 0건 (🔴#7) |
| 법무 완료 (24.3·24.4·24.7 / OQ-1·OQ-3) | 미확인 | 코드 범위 밖. 법적 문서는 배포 완료(`lobit-legal.vercel.app`)이나 법무 검토는 DRAFT 상태 |
| 운영 인력·모더레이션 가이드라인 확정 | ❌ | `apps/admin` 부재, 가이드라인 문서 없음 |
| 수명주기 상태 머신 QA 시나리오 | ✅ | `03_lifecycle_reports.test.sql` + `06_memorial_notifications.test.sql` |

**판정: 게이트 1 출시 불가.** 8개 항목 중 충족 2, 부분 1, 미충족 4, 미확인 1.

§4.2 품질 기준은 3/4 충족 — 단위 테스트 ✅(34 pass/1 skip), Lint·TS strict ✅(CI 강제), EAS Build는 시뮬레이터 프로파일만 FINISHED, 코호트 지표는 출시 후 항목.

---

## 출시까지의 최단 경로

🔴 8건 중 **#1·#2·#3은 코드 수정 반나절 규모**, **#7·#8은 시크릿 설정만으로 해소**된다.
실질 임계 경로는 **#4(cron+FCM) · #5(Maestro 4플로우) · #6(소셜 로그인)** 이며, 이 셋을 처리하면 Match Rate는 약 88~90%대, DoD는 법무·운영 항목을 제외하고 전 항목 충족이 가능하다.

#4와 #6은 외부 계정(Firebase, Apple Developer $99, Kakao OIDC)에 막혀 있고, #5는 외부 의존 없이 착수할 수 있다.

---

## 미확인 영역 (판정에서 제외)

법무 진행 상황(OQ-1·OQ-3) · EAS 프로덕션 빌드 실행 결과 · 시드 콘텐츠 운영 준비 · 모더레이션 가이드라인 — 모두 저장소 밖 증빙이 필요하다.

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-08-07 | Initial gap analysis — Match Rate 61.0% (100항목) | gap-detector |
| 0.2 | 2026-08-09 | Act 사이클 6회 반영 재산정 — **82.2%** (101항목). 항목 재구성 + E2E 실체·cron 스케줄·계측 SDK 실배선 신규 점검. 🔴 8건 도출, 이전 🔴 2건 해소 확인. 기록돼 있던 90%는 과대 산정으로 정정 | gap-detector + 메인 세션 코드 재확인 |
