# Pawcket Gate 1 PDCA Cycle Report

> **Summary**: 게이트 1(계정·루틴·가족 공유·단순 피드) 개발 중간 결산. Match Rate 82.2%로 90% 출시 게이트 미달, 도출 갭 8건 중 3건은 코드 수정, 2건은 시크릿 설정, 3건은 외부 계정 대기.
>
> **Project**: Pawcket (pawcket-PRD-v1.1.md 기준)
> **Report Version**: 0.1.0 (Check Phase → Act Iteration 6회 반영)
> **Report Author**: gap-detector agent + 메인 세션 코드 재확인
> **Date**: 2026-08-09
> **Status**: In Progress — 출시 불가 (DoD 판정), 추가 작업 필수

---

## 1. PDCA 사이클 요약

### 1.1 사이클 경과

| 단계 | 일시 | 내용 | 산출물 |
|---|---|---|---|
| Plan | 2026-08-06 | FR-01~16, NFR, DoD 정의 | docs/01-plan/features/pawcket.plan.md |
| Design | 2026-08-06 | 스키마(23테이블, RLS), RPC/EF 설계, 상태 머신 | docs/02-design/features/pawcket.design.md |
| Do | 2026-08-07 ~ 2026-08-08 | 마이그레이션 11개, RN 앱, Admin, 테스트 | 코드베이스 구현 |
| Check | 2026-08-07 | 초차 분석: 61.0% (100항목) | docs/03-analysis/pawcket.analysis.md v0.1 |
| Act 1~6 | 2026-08-08 ~ 2026-08-09 | 코드 수정·통합 테스트 추가 → 90.0% 기록 → 재산정 82.2% | 커밋 반영 |
| **이번 Check** | **2026-08-09** | **재산정 (항목 101개, 갭 재구성)** | **docs/03-analysis/pawcket.analysis.md v0.2** |

### 1.2 Match Rate 추이

```
61.0% (v0.1, 2026-08-07) 
  ↓ [Act 1~6 반영, 주요: DB검증+테스트 추가]
90.0% (메모리 기록 — 과대 산정)
  ↓ [재산정: 항목 재구성, E2E 실체·cron·계측SDK 포함]
82.2% (v0.2 최신, 2026-08-09) ← 신뢰도 높음
```

**핵심 판정**: 이전 90%는 다음 이유로 과대 산정이었다:
- 항목 수를 100에서 101로 재구성하며 누락된 점검 영역 추가
- E2E(Maestro) 실체 확인 — 0 파일 발견
- cron 스케줄 실체 확인 — 마이그레이션에 0건
- 계측 SDK 실배선 확인 — PostHog/Sentry 키 미설정

**출시까지**: 82.2%에서 90% 달성에는 출시 차단 갭 8건 중 **최소 4건** 해소 필요 (현재 경로: #1·#2·#3 코드 + #5 Maestro).

---

## 2. 구현 현황

### 2.1 백엔드 스키마·API

| 항목 | 현황 |
|---|---|
| **마이그레이션** | 11개 (0001~0011), 23개 테이블, 8개 enum 타입 완성 |
| **RLS 정책** | 전 테이블 ON, 양방향 필터(blocks), rate limit(0010) |
| **보안 트리거** | pets_status_guard(상태 머신), T1_hide_immediate(신고 티어), 포인트 트리거, 카운터 캐시(부분) |
| **RPC 구현** | 9종 완성 — `signup_complete`, `complete_routine`, `undo_routine`, `create_pet`, `invite_guardian`, `accept_invite`, `transfer_pet`, `point_balance`, `delete_sole_guardian_pets` |
| **Edge Function** | 3종 중 1.5종 완성 — `media-ingest`(EXIF 제거 로직 완비, 비원자성 우려), `account-delete`(코드 완성, 재인증 미동작), `push-dispatch`(FCM 실발송 TODO) |

### 2.2 클라이언트 구현

| 항목 | 현황 |
|---|---|
| **화면** | 5종 완성 (Onboarding·Today·Feed·Profile·ConsentSettings) + CommentsModal |
| **서비스 계층** | 7종 — auth, pet, routine, feed, point, push, analytics |
| **상태 관리** | Zustand(로컬) + TanStack Query(서버) 확정 구현 |
| **오프라인 큐** | expo-sqlite 기반, `queue-singleton.ts` 실배선 |
| **계측** | PostHog/Sentry 초기화 코드 완성, 태소노미 18종 중 17종 발행 (🔴#7로 실수집 안 됨) |

### 2.3 테스트

| 카테고리 | 수량 | 상태 |
|---|---|---|
| **DB (pgTAP)** | 31 assertion / 6 파일 | ✅ 모두 통과, RLS·동시성·추모·신고티어 커버 |
| **통합 (Vitest)** | 34 pass / 1 skip | ✅ EXIF 통합 테스트 CI 실행(token 차단 회피), 오프라인 큐·Result 매핑 포함 |
| **E2E (Maestro)** | **0 파일** | ❌ 미착수 — 동시성·오프라인·계정삭제 재로그인 미검증 |

### 2.4 배포·운영

| 항목 | 현황 |
|---|---|
| **CI/CD** | ci.yml 2잡 (lint·타입체크, EXIF 통합) — Supabase advisor 게이트는 `continue-on-error` 상태 |
| **EAS 빌드** | development-simulator 프로파일만 FINISHED, 실기기·프로덕션 미실행 |
| **Supabase 인스턴스** | 원격 ap-northeast-2(서울) 운영 중, 어드바이저 에러 0건 |
| **Admin 대시보드** | `apps/admin` 디렉토리 부재 (신고 큐·SLA 뷰 미구현) |

---

## 3. 카테고리별 Match Rate

재산정 기준 (v0.2, 101항목):

| 카테고리 | 항목 수 | ✅ | ⚠️ | ❌ | Match Rate | 이전(v0.1) | 변화 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **A. 데이터 모델** (테이블·제약·트리거·RLS) | 22 | 20 | 2 | 0 | **95.5%** | 84.1% | +11.4 |
| **B. API** (RPC 9 + EF 3 + 에러 규약) | 13 | 10 | 3 | 0 | **88.5%** | 66.7% | +21.8 |
| **C. 화면** (5종+모달) | 11 | 4 | 7 | 0 | **68.2%** | 40.9% | +27.3 |
| **D. 에러 처리** (규약·재시도·매핑) | 7 | 3 | 3 | 1 | **64.3%** | 57.1% | +7.2 |
| **E. 보안 체크리스트** | 7 | 6 | 1 | 0 | **92.9%** | 57.1% | +35.8 |
| **F. 테스트** (pgTAP·E2E·시나리오) | 11 | 5 | 5 | 1 | **68.2%** | 18.2% | +50.0 |
| **G. 레이어 규칙** | 5 | 4 | 1 | 0 | **90.0%** | 50.0% | +40.0 |
| **H. Plan FR-01~16** | 16 | 8 | 8 | 0 | **75.0%** | 62.5% | +12.5 |
| **I. 컨벤션** | 9 | 7 | 2 | 0 | **88.9%** | 83.3% | +5.6 |
| **전체** | **101** | **67** | **32** | **2** | **82.2%** | 61.0% | **+21.2** |

> 산식: `(✅ + ⚠️×0.5) / 전체` = 83.0 / 101

**강점**: A(95.5%) 백엔드 충실, E(92.9%) 보안 단계별 강제, F(68.2%) 테스트 대폭 개선.
**약점**: C(68.2%) UI 완성도, D(64.3%) 에러 계약, F E2E 공백(❌ 1건).

---

## 4. 출시 차단 갭 (🔴 8건)

### 4.1 갭 목록 및 조치 규모

| # | 갭 제목 | 파일 | 근거 | 심각도 | 조치 |
|:--:|---|---|---|:--:|:---:|
| 1 | **계정 삭제 재인증 미동작** | `apps/mobile/src/services/auth-service.ts:88-96` | EF가 10분 초과 로그인을 401로 거부하는데 클라이언트에서 모든 오류를 UNKNOWN으로 매핑 → 재로그인 유도 불가 | 🔴 출시 차단 | **반나절** — RPC hint 외 HTTP 오류도 `AUTH_REVERIFY`로 매핑하는 Result 모듈 수정 |
| 2 | **`transfer_pet` 자기이관 → owner 0명** | `supabase/migrations/0005_rpc_*.sql` | `p_to_user = auth.uid()`로 호출하면 owner 검사를 통과한 뒤 role을 'family'로 덮음 → 보호자 사라짐 | 🔴 출시 차단 | **반나절** — 자기이관 가드 추가, 회귀 테스트 신설 |
| 3 | **마지막 owner 자기삭제 → 고아 pet** | `supabase/migrations/0001_schema.sql:261-262` | `guardians_delete_self` 트리거가 마지막 owner도 자신을 삭제 허용 | 🔴 출시 차단 | **반나절** — pet_guardians 트리거 신설 (owner 최소 1명 유지) |
| 4 | **루틴 알림 전 경로 미작동** | `supabase/functions/push-dispatch/index.ts:22-24`, 마이그레이션 | FCM 발송 TODO + cron.schedule 호출 구간 0건 → `due_notifications` RPC는 완비되나 스케줄러 미동작 | 🔴 출시 차단 | **1~2일** — Firebase(FCM) 계정 필수 + cron 마이그레이션 신설 + FCM 실발송 구현 |
| 5 | **E2E 테스트 0건** | `.maestro/` 디렉토리 부재 | pgTAP이 못 덮는 동시성(멀티 클라)·오프라인 재동기화·계정삭제 재로그인 3종 미검증 | 🔴 출시 차단 (Plan §8.1 필수) | **1일** — Maestro 4 flow 신설 (외부 의존 0, 로컬 에뮬 + 로컬 supabase에서 실행 가능) |
| 6 | **소셜 로그인 부재** | `apps/mobile/src/features/auth/screens/OnboardingScreen.tsx:63`, `auth-service.ts:49` | Apple 로그인만 stub, Kakao/Google 0 → Apple token revoke(계정삭제 필수 경로) 미검증 | 🔴 출시 차단 (FR-01) | **1~2주** — Apple Developer $99 + Kakao/Google OIDC 설정 + 테스트 앱 승인 대기 |
| 7 | **계측 실수집 0건** | `eas.json` 전체, `apps/mobile/src/services/analytics.ts:28-32` | PostHog 키 미설정 (`EXPO_PUBLIC_POSTHOG_KEY`) → initAnalytics가 조기 반환해 모든 track() 무시 | 🔴 출시 차단 (DoD "이벤트 가동") | **설정만** — eas.json의 모든 프로파일에 PostHog 프로젝트 키 추가 |
| 8 | **crash-free 측정 불가** | `eas.json`, `apps/mobile/src/lib/sentry.ts:7` | Sentry DSN 미설정 (`EXPO_PUBLIC_SENTRY_DSN`) → Sentry 초기화 안 됨 | 🔴 출시 차단 (DoD "crash-free 99.5%") | **설정만** — eas.json의 프로덕션/스테이징 프로파일에 Sentry DSN 추가 |

### 4.2 임계 경로 분석

```
외부 의존 없음 (지금 시작 가능):
  ├─ #1·#2·#3: 코드 수정 (합 반나절 ~ 1일)
  └─ #5: Maestro 작성 (1일)
  → 완료 시 Match Rate ~88%

외부 계정 설정 대기:
  ├─ #4: Firebase(FCM 설정) + cron 구현 (~1~2일)
  ├─ #6: Apple/Kakao 개발자 등록 + 테스트 빌드 승인 (~1~2주)
  └─ #7·#8: 시크릿 추가 (30분)
  → 완료 시 Match Rate ~92% + DoD 충족 가능
```

**현실적 목표 (1주일)**: 
- #1·#2·#3·#7·#8·#5 완료 → Match Rate 88% 
- #6 진행 중(개발자 계정 신청, 테스트 플라이트 업로드)
- #4 구현 준비(Firebase console에서 키 발급받으면 즉시 구현)

---

## 5. 게이트 1 DoD 판정

### 5.1 정의된 DoD 항목 (Plan §4.1)

| 항목 | 판정 | 충족 여부 | 근거 |
|---|:--:|:--:|---|
| **2.1 In Scope 기능 전체 구현** | ❌ | 미충족 | 소셜 로그인 3종(🔴#6), FCM 실발송+cron(🔴#4), care_schedules UI(FR-15) 미충족 |
| **crash-free 99.5% (베타 측정)** | ❌ | 미충족 | Sentry DSN 미설정으로 측정 불가(🔴#8) |
| **계정 삭제 스토어 심사 통과** | ⚠️ | 부분 | 서버 기능 완비하나 🔴#1(재인증 미동작), 🔴#6(Apple 로그인 부재)로 실제 삭제 대부분 실패 예상 |
| **EXIF 제거 파이프라인 QA 통과** | ✅ | 충족 | `media-ingest:50-64` 구현 + CI 차단 게이트 + 픽스처 자체검증 |
| **이벤트 태소노미 가동** | ❌ | 미충족 | 코드는 17/18 발행하나 PostHog 키 미설정으로 실수집 0건(🔴#7) |
| **법무 완료** (24.3·24.4·24.7 / OQ-1·OQ-3) | ❓ | 미확인 | 저장소 밖 항목. 법적 문서는 https://pawcket-legal.vercel.app 배포됨(DRAFT 상태), 법무 자문 진행 상황 미확인 |
| **운영 인력·모더레이션 가이드라인 확정** | ❌ | 미충족 | `apps/admin` 부재, 가이드라인 문서 없음 |
| **수명주기 상태 머신 QA 시나리오** | ✅ | 충족 | `03_lifecycle_reports.test.sql` + `06_memorial_notifications.test.sql` 전수 검증 |

**판정: 게이트 1 출시 불가**

| 항목 | 수량 |
|:--:|---:|
| 충족 (✅) | 2 |
| 부분 (⚠️) | 1 |
| 미충족 (❌) | 4 |
| 미확인 (❓) | 1 |

---

## 6. Act 사이클별 성과

### 6.1 이전 🔴 2건 — 모두 해소 (v0.1 → v0.2)

#### 🔴 A-1: `pet_guardians` 권한 상승 결함

**문제** (v0.1 분석): RLS 정책이 없어 일반 사용자가 타인의 반려동물에 자신을 owner로 삽입 가능.

**해소** (v0.2 확인):
```
0005 마이그레이션에서:
  - 삭제됨: guardians_insert_self_owner, pets_insert_auth 정책
  - 현황: pets·pet_guardians INSERT는 모두 차단
           쓰기는 create_pet (0005:37), accept_invite (0001:207-209) RPC만 경유
  - 테스트: 01_rls_guardians.test.sql에 "B가 A의 pet에 자신을 owner로 삽입 시도 → 차단" 회귀 테스트 추가
```

✅ **해소 확인**

#### 🔴 C-1: 루틴 생성 경로 전무

**문제** (v0.1 분석): 반려동물 생성 후 루틴이 자동 생성되지 않아 사용자가 수동 설정 필요.

**해소** (v0.2 확인):
```
0005 RPC create_pet:40-52 에서:
  - 동일 트랜잭션에서 종별 기본 루틴 5종 자동 시드
  - 진입 경로 2개:
    1. OnboardingScreen.tsx:224-234 (온보딩 중 펫 등록)
    2. ProfileScreen.tsx:165-171 (프로필에서 반려동물 추가)
```

✅ **해소 확인**

### 6.2 Act 1~6 동안의 개선 사항

| 영역 | v0.1 | 해소 경로 | v0.2 |
|---|:--:|---|:--:|
| DB 검증 테스트 | 0 assertion | pgTAP 신설 | 31 assertion |
| 통합 테스트 | 5 테스트 | 추가 + EXIF CI 게이트 | 34 pass / 1 skip |
| Sentry 초기화 | 0줄 | 구현 | sentry.ts:5-9 + App.tsx:36 |
| 계측 발행 | 3/18 | 추가 | 17/18 |
| ESLint 강제 | 없음 | 신설 | eslint.config.js + CI |
| Rate limit | 0건 | 구현 | 신고 10/h, 초대 5/24h, media 20/h |
| 자정 wrap | 결함 | 수정 | least(\|d\|, 86400-\|d\|) |
| Comments blocks | 미필터 | 양방향 필터 | 0005:60-68 |

---

## 7. 다음 액션 (출시까지)

### 7.1 외부 의존 없음 (지금 시작 가능)

**목표**: 현재부터 시작해 **1일 내 완료 가능** → Match Rate **88%**

1. **🔴#1: 계정 삭제 재인증 고정** (반나절)
   - 파일: `apps/mobile/src/lib/result.ts`, `auth-service.ts:88-96`, `supabase/functions/account-delete/index.ts:24-30`
   - 작업: 
     - `codeFromHttpStatus(status)` 추가 — 401 → `AUTH_REVERIFY`
     - `deleteAccount`에서 EF HTTP 오류를 Result로 매핑
     - 테스트: 재인증 필요 UI가 표시되는지 확인

2. **🔴#2: `transfer_pet` 자기이관 가드** (반나절)
   - 파일: `supabase/migrations/0005_rpc_*.sql`
   - 작업:
     - `IF p_to_user = auth.uid() THEN RAISE EXCEPTION ...`
     - 회귀 테스트: `01_rls_guardians.test.sql`에 "자신에게 이관 시도 → 차단" 추가
     - 추가 테스트: owner 권한 이관 후 역할 검증

3. **🔴#3: 마지막 owner 자기삭제 방지** (반나절)
   - 파일: `supabase/migrations/0001_schema.sql`
   - 작업:
     - `pet_guardians` 트리거 신설: `BEFORE DELETE ... IF (SELECT COUNT(*) FROM pet_guardians WHERE pet_id = OLD.pet_id AND role='owner') = 1 THEN RAISE EXCEPTION`
     - 테스트: 단독 owner가 자신 삭제 시도 → 차단

4. **🔴#5: Maestro E2E 4 흐름** (1일)
   - 디렉토리: `.maestro/`
   - 작업:
     ```
     flow1_concurrent_routine.yaml
       - 기기 2개 에뮬 시작 → 같은 루틴 동시 완료 → 기록 1개, 포인트 1회, 완료자 표시 검증
     
     flow2_offline_sync.yaml
       - 비행기 모드 → 3건 기록 → 재접속 → 서버 정확히 3건, 재전송 증가 없음
     
     flow3_memorial_and_undo.yaml
       - memorial 전환 → 루틴 숨김 → 7일 내 취소 → 복원 검증
     
     flow4_account_deletion.yaml
       - 가족 공동 pet → 계정 삭제 → 기록 익명화 → 재로그인 불가 검증
     ```
   - 실행: `maestro test .maestro/flow*.yaml --format xml` (CI/로컬 에뮬)

### 7.2 시크릿 설정만 (30분)

**목표**: eas.json + 배포 환경에 환경 변수 추가 → 계측·에러 추적 가동

5. **🔴#7: PostHog 키 설정**
   - 파일: `eas.json` (4개 프로파일: simulator, preview, staging, production)
   - 작업: 각 프로파일의 `env` 객체에 추가
     ```json
     "env": {
       "EXPO_PUBLIC_POSTHOG_KEY": "@env:POSTHOG_KEY_<profile>"
     }
     ```
   - EAS 시크릿 설정: `eas secret:create --scope project POSTHOG_KEY_production <실제_키>`
   - 검증: 앱 실행 후 PostHog 대시보드에 이벤트 수신 확인

6. **🔴#8: Sentry DSN 설정**
   - 파일: `eas.json` (production, staging 프로파일)
   - 작업:
     ```json
     "env": {
       "EXPO_PUBLIC_SENTRY_DSN": "@env:SENTRY_DSN_<profile>"
     }
     ```
   - EAS 시크릿: `eas secret:create --scope project SENTRY_DSN_production <DSN>`
   - 검증: 의도적 에러 발생 후 Sentry 대시보드에 이벤트 수신

### 7.3 외부 계정 대기 (병렬 진행)

**목표**: 외부 계정 설정 후 구현 (1~2주)

7. **🔴#4: Firebase FCM + cron 스케줄** (1~2일 구현 시간)
   - 외부 준비:
     - Firebase Console에서 프로젝트 생성 후 FCM Server API 키 발급
     - Supabase Edge Functions 환경 변수에 추가 (`FCM_API_KEY`)
   - 코드 작업:
     - `push-dispatch/index.ts:22-24` FCM 실발송 구현
     - `supabase/migrations/0012_*.sql` 신규: `cron.schedule('push-notify', 'SELECT due_notifications()')` — 매시간 실행
   - 테스트: 루틴 예약 시간에 FCM 푸시 도착 검증

8. **🔴#6: 소셜 로그인 구현** (1~2주 외부 승인 포함)
   - 외부 준비:
     - Apple Developer 계정($99 연 구독료) + 앱 번들 ID 등록
     - Kakao Developers: OAuth 클라이언트 생성, 리다이렉트 URI 등록
     - Google Cloud Console: OAuth 동의 화면 설정, 테스트 사용자 추가
   - 코드 작업:
     - `OnboardingScreen.tsx:63` Apple/Kakao/Google 로그인 버튼 구현
     - `auth-service.ts:49-70` 각 소셜 로그인 함수 구현
     - `account-delete` EF에서 Apple token revoke 실제 호출 검증(현재는 코드만 존재)
   - 테스트: 각 플랫폼 테스트 앱에서 로그인 후 계정 삭제 E2E

---

## 8. 범위 밖으로 확인된 사항

### 8.1 이연 결정 (갭으로 계상하지 않음)

| 항목 | 확인 결과 |
|---|---|
| **Realtime 이연** | 설계 의도: 루틴 공유·긴급만 → 코드 실현: Realtime 0건, 모두 TanStack Query 폴링으로 대체 ✅ 설계 정합 |
| **i18n 이연** | 설계 의도: 게이트 2 이연 → 코드 실현: i18n 라이브러리 0, 하드코딩 150~160건, 탭 라우트까지 한글 — 향후 비용 높음 |
| **feed_events 이연** | 설계 의도: 게이트 2 이연 → 코드 실현: 스키마·구현 모두 부재 ✅ 설계 정합 |

### 8.2 부수 정보

#### 법적·도메인
- **법적 문서**: 배포 완료 (https://pawcket-legal.vercel.app)
  - 개인정보처리방침, 이용약관, 위치정보이용약관, 계정삭제 안내, 고객지원
  - **상태**: DRAFT — 법무 검토 미완료 (OQ-3)
- **도메인**: pawcketapp.com 미구매
- **연락처**: privacy@pawcketapp.com 미수신 상태

#### 빌드·배포
- **EAS 빌드**:
  - ✅ development-simulator: FINISHED
  - ❌ preview (iOS 실기기): 미실행
  - ❌ production: 미실행
- **Supabase**:
  - 원격 인스턴스: ap-northeast-2 (서울)
  - 보안 어드바이저: ERROR 0건 (WARNING 1건 — 외래키 제약)

#### 계측·모니터링
- **PostHog**: 프로젝트 신설, 프로덕션 키 미설정
- **Sentry**: 프로젝트 신설, DSN 미설정
- **계측 이벤트 발행**:
  - 계획: 18종 (signup, consent, pet, routine, post, report, account_delete, push)
  - 현황: 17/18 발행 (`pet_memorialized`는 클라이언트 발행 확정, 서버 트리거 아님)
  - 누락: 공통 속성 `app_version`, `locale`, `pet_id` 대부분 미부착

---

## 9. 요약 및 권장사항

### 9.1 현재 상태

- **Match Rate**: 82.2% (재산정, 신뢰도 높음)
- **게이트 1 판정**: **출시 불가** (DoD 미충족 4/8)
- **출시 차단 갭**: 8건
  - 코드 수정: 3건 (반나절 ~ 1일)
  - 시크릿 설정: 2건 (30분)
  - 외부 계정 대기: 3건 (1~2주)

### 9.2 즉시 조치 권장

1. **우선순위 1 (내일)**: 🔴#1·#2·#3 코드 수정 + 🔴#7·#8 시크릿 설정
   - 기대 효과: Match Rate **86%**, 계측·에러 추적 가동
   
2. **우선순위 2 (2~3일)**: 🔴#5 Maestro 4 흐름 작성
   - 기대 효과: Match Rate **88%**, DoD 테스트 항목 충족
   
3. **병렬 진행**: 🔴#4 Firebase 계정 신청, 🔴#6 Apple/Kakao 개발자 등록
   - 기대 효과: 1주 후 완료 시 Match Rate **92%+**, DoD 출시 판정 가능

### 9.3 법무·운영 경로 (병렬, 저장소 밖)

- OQ-1(상표·도메인): 즉시 KIPRIS·USPTO 검색, 출원 착수
- OQ-3(법무 자문): 현재 진행 중 — 변호사 최종 검토 완료 시점 확인
- 모더레이션 가이드라인: 신고 3티어 정책 문서 작성 필수
- Admin 최소 (신고 큐·SLA 뷰): 2~3일 Next.js 구현

---

## 10. 변경 이력

| 버전 | 일시 | 내용 | 저자 |
|---|---|---|---|
| 0.1 | 2026-08-09 | PDCA Check v0.2 기반 중간 결산 보고서 신설 — Match Rate 82.2%, DoD 출시 불가, 갭 8건 도출 | report-generator |

---

## 부록: 참고 링크

- **Plan**: docs/01-plan/features/pawcket.plan.md
- **Design**: docs/02-design/features/pawcket.design.md
- **Analysis (최신)**: docs/03-analysis/pawcket.analysis.md (v0.2, 2026-08-09)
- **PRD**: docs/pawcket-PRD-v1.1.md §27 (출시 게이트 정의)
- **메모리**: docs/.bkit-memory.json (pdcaHistory.pawcket)
