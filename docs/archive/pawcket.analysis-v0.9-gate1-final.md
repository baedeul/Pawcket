# Pawcket Analysis Report

> **Analysis Type**: Gap Analysis (PDCA Check)
>
> **Project**: Pawcket
> **Version**: 0.1.0 (pre-release)
> **Analyst**: gap-detector agent (Claude) — 주요 판정은 메인 세션에서 코드 재확인
> **Date**: 2026-08-10 (v0.9 — Apple 실기기 검증 + Kakao·Google 구현)
> **Design Doc**: [pawcket.design.md](../02-design/features/pawcket.design.md)
> **Plan Doc**: [pawcket.plan.md](../01-plan/features/pawcket.plan.md)
> **Overall Match Rate**: **85.1%** (✅71 / ⚠️30 / ❌0, 101항목)
> **산정 이력**: 61.0% → 82.2% → 85.1% → 84.2% → 84.7% → **85.1% (v0.7·v0.8·v0.9)**

---

## 0. 총괄 Match Rate

| 카테고리 | 항목 수 | ✅ | ⚠️ | ❌ | v0.7 | v0.6 | 증감 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| A. §3 데이터 모델 (테이블·제약·트리거·RLS) | 22 | 21 | 1 | 0 | **97.7%** | 97.7% | — |
| B. §4 API (RPC 9 + EF 3 + 에러 규약) | 13 | 11 | 2 | 0 | **92.3%** | 92.3% | — |
| C. §5 화면 | 11 | 4 | 7 | 0 | **68.2%** | 68.2% | — |
| D. §6 에러 처리 | 7 | 5 | 2 | 0 | **85.7%** | 85.7% | — |
| E. §7 보안 체크리스트 | 7 | 6 | 1 | 0 | **92.9%** | 92.9% | — |
| F. §8 테스트 계획 | 11 | 5 | 6 | 0 | **72.7%** | 72.7% | — |
| G. §9 레이어 규칙 | 5 | 4 | 1 | 0 | **90.0%** | 90.0% | — |
| H. Plan FR-01~16 | 16 | 8 | 8 | 0 | **75.0%** | 71.9% | ▲3.1 |
| I. 컨벤션 | 9 | 7 | 2 | 0 | **88.9%** | 88.9% | — |
| **전체** | **101** | **71** | **30** | **0** | **85.1%** | 84.7% | ▲0.4 |

산식은 v0.1부터 동일: `(✅ + ⚠️×0.5) / 전체` = 86.0 / 101.

> **v0.5·v0.6은 전면 재스캔이 아니다.** v0.5는 §6.2 위반 수정을, v0.6은 Android 실행 검증을
> 해당 항목에만 반영했다. 나머지 항목의 판정 근거는 v0.4 그대로다.
>
> **v0.6에서 총괄은 움직이지 않았다.** FR-07의 오프라인 분기가 처음으로 실행 검증돼
> v0.4의 강등 근거는 사라졌지만, 같은 실행이 새 결함(오프라인 완료가 약 3분간 유실 가능)을
> 드러내 ⚠️가 유지된다. 사유가 바뀌었을 뿐이다.
>
> **v0.9도 총괄은 움직이지 않는다.** Apple 로그인이 실물 기기에서 처음 검증됐고
> Kakao·Google 코드가 전부 올라갔지만, 후자는 **실행 검증이 0건**이다(콘솔 키 대기).
> v0.8이 "CI에 붙였으나 한 번도 돌지 않았다"를 이유로 ✅를 주지 않은 것과 같은 기준이다.
> **코드가 있다는 것은 이 문서에서 ✅의 근거가 아니다** — v0.3의 과대 계상이 그 교훈이었다.

### 숫자가 내려간 이유 — v0.3이 과대 계상이었다

**이번 사이클에 기능이 후퇴한 것은 없다.** 반대로 앱은 처음으로 실제 동작하게 됐다.
점수가 내려간 것은 **v0.3이 아직 벌지 않은 크레딧을 이미 반영해 뒀기 때문**이다.

Maestro 흐름을 실제로 돌려 보니 앱의 핵심 경로 3개가 죽어 있었다.

| 결함 | v0.3 시점 실제 상태 | 근거 |
|---|---|---|
| 루틴 완료 | `crypto.randomUUID()`가 `try` 밖(구 `routine-service.ts:83`)이고 RN/Hermes에 전역 `crypto`가 없어 `complete()`가 거부된 프로미스가 됨. 이 지점은 `supabase.rpc` 호출보다도 큐 적재보다도 **앞**이라 **온라인·오프라인 경로가 둘 다** 죽음 | kong 로그에 `rpc/complete_routine` 0건, `routine_logs` 0행, 앱 큐 0행 |
| 온보딩 프로필 단계 | `App.tsx`의 `hasProfile === false`라 조회 전 MainTabs가 잠깐 뜨고 → TodayScreen이 알림 권한 Alert을 띄워 프로필 입력을 통째로 덮음 | 시뮬레이터에서 모든 터치 무반응 재현 |
| 로그인 유지 | `persistSession: true`인데 `storage` 미지정이라 세션이 메모리에만 남음 | 앱 재시작마다 로그인 화면 |

특히 첫 번째는 `TodayScreen.tsx`의 `await`가 거부를 받아 `onComplete` 전체가 중단되므로
롤백도 Alert도 `invalidateQueries`도 실행되지 않는다 — **화면에는 완료 표시가 영구히 남고
서버에는 아무것도 없는** 상태였다. 커밋 `c46d3da`·`bba0b35`·`1da367a`로 전부 수정했다.

v0.3 판정을 그 실제 상태로 소급 보정하면 이렇게 된다.

| 항목 | v0.3 판정 | 실제였어야 할 판정 |
|---|:--:|:--:|
| C 온보딩 화면 | ✅ | ❌ (프로필 단계 조작 불가) |
| C §5.2 낙관적 UI | ✅ | ❌ (거짓 상태 영구 고착) |
| C §5.2 완료 취소 UI | ✅ | ❌ (로그가 없어 항상 가드 Alert) |
| D §6.2 Result throw 금지 | ✅ | ⚠️ |
| H FR-01 로그인 | ⚠️ | ❌ (재시작마다 로그아웃) |
| H FR-06 루틴 체크 | ⚠️ | ❌ |
| H FR-07 오프라인 기록 | ✅ | ❌ (enqueue 도달 불가) |
| H FR-09 포인트 | ✅ | ⚠️ (RPC 미도달, DB측만 검증) |

```
v0.3 게시치   85.1%   ← 과대
v0.3 실제     79.2%   ← 앱이 실제로 할 수 있었던 것 (추정)
v0.4 현재     84.2%   ← 실질 +5.0%p 복구
```

> 79.2%는 **추정치다.** v0.3 문서가 C 카테고리의 ✅ 4건을 열거하지 않아 구성이 복원되지 않는다.
> 위 표는 "온보딩·낙관적 UI·완료 취소가 그 4건에 포함된다"는 가정 위의 값이다.
> v0.4 판정 자체는 이 가정에 의존하지 않는다.

**교훈은 산정 방법에 있다.** v0.3까지의 판정은 전부 정적 근거(코드가 있는가)였고,
"그 코드가 기기에서 실행되는가"는 한 번도 확인하지 않았다. v0.3 문서는 심지어
`crypto.randomUUID()`가 try 밖이고 폴리필이 없다는 것을 **스스로 적어 두고도**
🟡(QA 전 권장)로 분류했다. 규약 위반을 규약 항목이 아니라 잡항목으로 흘려보낸 것이다.

> **v0.3의 오탐 정정은 그대로 유효하다.** `CREATE OR REPLACE FUNCTION`은 기존 함수의
> 권한을 보존하므로 E는 92.9%를 유지한다. 이번 산정에서 다시 건드리지 않았다.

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

> **숫자는 그대로지만 ✅의 성격이 바뀌었다.** 위 ⚠️ 7건 중 이번 사이클에 해소된 것은 0건이다.
> 대신 ✅ 4건 중 온보딩·낙관적 UI·완료 취소 3건은 v0.3에서 **정적 근거로만** ✅였고
> 실제로는 죽어 있었다. 지금은 흐름 01·02의 **실행 근거**로 ✅다.
> 같은 68.2%지만 신뢰도가 다르다.

---

## D. Design §6 에러 처리 (85.7%, ▲7.1 — v0.5에서 §6.2 위반 해소)

### ⚠️ 잔여 2건

| 항목 | 파일 | 내용 |
|---|---|---|
| 큐 드롭 알림 | `routine-service.ts` `flush()` | `onDrop` 미전달 — `offline-queue.ts:38,58`은 지원한다 |
| 재시도 백오프 | `offline-queue.ts:25-27`, `:56` | `backoffMs()` 호출자 0 — 지연 없이 최대 5회만 강제 |

### §6.2 Result throw 금지 — v0.4 ⚠️ → v0.5 ✅

`pawcket.design.md:340`은 "서비스 계층은 `Result<T, AppError>` 반환(throw 금지)"다.
루틴 완료 결함(`crypto.randomUUID`)은 **고립된 실수가 아니라 패턴이었다.** v0.4의 전수 점검이
서비스 파일 11개 중 4개에서 같은 클래스를 찾아냈고, v0.5에서 전부 수정했다.

| 위치 | 위반 | 조치 |
|---|---|---|
| `feed-service.ts` 6건 | `user.user!.id` — `getUser()`는 세션이 없어도 **거부하지 않고** `user: null`로 resolve하므로 단언이 `TypeError`. 좋아요·댓글·저장·신고·차단이 Result 에러가 아니라 **크래시**로 나왔다 | `currentUserId()` 경유 |
| `settings-service.ts` 2건 | 동일 (동의 저장·푸시 프롬프트 기록) | 〃 |
| `push.ts:17` | `requestPermissionsAsync()`가 try 밖 | try 확장 |
| `push.ts:12-13` | `permissionStatus()`가 Result 미반환 + 무보호. `TodayScreen`의 async IIFE에 `.catch`가 없어 실패하면 **푸시 프롬프트 effect가 통째로 조용히 죽었다** | `Result<PushPermissionStatus>` 반환 |
| `routine-service.ts` enqueue | `store.enqueue()`가 try 밖 → sqlite 쓰기가 던지면 `c46d3da`가 고친 것과 **똑같은 실패 형태**가 된다. 하필 네트워크가 이미 실패했을 때만 도는 분기였다 | try + 실패 시 낙관적 성공 대신 `NETWORK` 반환 |
| `routine-service.ts` `listTodayLogs` | `slotFor` 미보호 — 같은 파일의 `complete()`는 감쌌다(비일관) | try |
| `routine-service.ts` `flush()` | Result 미반환 + 거부 가능. `App.tsx:45,47`이 `void` 호출이라 sqlite가 손상되면 **포그라운드 복귀마다** unhandled rejection | `Result<{done,retried,dropped}>` |
| `routine-service.ts` `pendingCount()` | 동일 (react-query queryFn이라 쿼리 에러로 격하되긴 했다) | `Result<number>`, 화면은 실패 시 배지 감춤 |

**신규 `services/session.ts`** — `currentUserId(): Promise<Result<string>>`. 401·403은
`AUTH_REVERIFY`, 그 외 오류는 `NETWORK`으로 나눈다. 뭉뚱그리면 비행기 모드에서
"다시 로그인하라"고 하게 된다. 단위 테스트 4건(`services/__tests__/session.test.ts`).

**재발 방지.** `eslint.config.js`에 서비스 계층 한정 `@typescript-eslint/no-non-null-assertion`을
켰다. 위반을 일부러 넣어 규칙이 잡는 것을 확인했다. 서비스 계층의 잔여 단언은 0건이고,
남은 단언은 전부 화면 계층(렌더 가드 뒤)이다.

`getStore()` 자체는 원래 안전하다 — `queue-singleton.ts:9-14`가 내부에서 잡는다.

**검증.** typecheck·eslint 클린, vitest 53 통과/1 스킵, Maestro 흐름 01~05 재실행 5/5 통과
(동의 저장·루틴 완료·푸시 프롬프트 경로를 전부 건드렸으므로 실기 회귀 확인).

이전에 해소된 것: `codeFromErrorBody`(`result.ts:89-94`)가 EF 응답 `{error:{code,message}}`를
파싱하고, `auth-service.ts:122-131`이 `FunctionsHttpError.context`를 duck-typing으로 읽는다.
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

pgTAP **7파일 40 assertion**(v0.2 대비 +9), vitest **69 통과**/1 스킵(v0.9에서 소셜 로그인 12건 추가),
EXIF 통합 테스트가 CI에서 실제 실행 (`ci.yml:42-58`, `test -n "$TOKEN"`로 무음 skip 차단).

### ⚠️ 잔여 6건

| 항목 | 내용 |
|---|---|
| **Maestro E2E (부분)** | **iOS 흐름 01~05 + Android 흐름 01~06 완주.** 같은 흐름 파일이 양쪽에서 돈다 — 플랫폼별 매처 차이는 `subflows/assert-*.yaml`이 `${E2E_PLATFORM}`으로 흡수한다. `scripts/e2e.sh` + `npm run e2e:{ios,android}` + `.github/workflows/e2e.yml`. 이 실행들이 앱 결함 6건을 찾아냈다. ✅로 올리지 않는 이유 — ⑴ **e2e 워크플로가 아직 러너에서 돌지 않았다**(원격은 연결됐고 ci는 실행됐다), ⑵ 실물 기기 미검증, ⑶ 원격(preview) Supabase 대상 미실행 |
| 동시성 테스트 | `02_routine_concurrency.test.sql` — "완료자 안내" assert 없음, 순차 시뮬레이션 |
| 추모 경계 | `0001:112` 7일 **초과** 거부 분기 무커버 |
| 신고 티어 | `report_tier_for`(SQL) ↔ `report-tiers.ts` 교차 검증 부재, T2 무검증 |
| 오프라인 재동기화 | 단위 테스트만 — 실기기 왕복 미검증 (Maestro 기내모드는 Android 전용) |
| **UI 테스트 0** | `.test.tsx` 없음. `vitest.config.ts:5` include가 `*.test.ts`만 매치. E2E가 의존하는 testID 48개를 검증하는 자동 테스트가 없다 |

`supabase/functions/*`는 `eslint.config.js:11`·`ci.yml:20` **양쪽 모두에서 제외**돼 Deno 체크 스텝이 없다.

### 이 사이클이 드러낸 테스트 갭 자체

루틴 완료 결함은 **typecheck·eslint·vitest를 전부 통과하면서 기능이 죽어 있던** 사례다.
원인은 실행 환경 차이다 — Node에는 `crypto.randomUUID`가 있고 Hermes에는 없다.

회귀 테스트는 생겼다. `uuid.test.ts:8-17`의 `withoutWebCrypto()`가 `globalThis.crypto`를
제거해 Hermes를 재현하고 무예외·v4 형식·1000건 무충돌을 검증한다. 그러나 **구조적으로는
닫히지 않았다.**

1. **기본 환경이 여전히 Node다.** `vitest.config.ts:6` `environment: 'node'`.
   Hermes 재현은 한 파일이 `crypto` 하나에 대해서만 수동으로 한다.
2. **재발 방지 장치가 부분적이다.** v0.5에서 서비스 계층 한정
   `@typescript-eslint/no-non-null-assertion`을 켜 `user!.id` 클래스는 막았고,
   `vitest.config.ts`에 `@` alias를 추가해 서비스 계층도 테스트할 수 있게 됐다
   (첫 사례: `services/__tests__/session.test.ts`). 그러나 **`crypto.randomUUID` 쪽은
   여전히 무방비다** — `no-restricted-globals` 류 규칙이 없어 내일 다른 파일에 쓰면
   세 검사가 전부 통과한다.
3. **같은 클래스가 남아 있다.** `routine-slots.ts:14`의 `Intl.DateTimeFormat(..., {timeZone})` —
   Node는 full ICU, Hermes는 역사적으로 미탑재. 결함은 아니다(흐름 01·02가 `slotFor` 실행을
   요구하므로 시뮬레이터에서 사실상 검증됐다). 다만 **검증한 주체가 테스트 스위트가 아니라
   E2E 실행이라는 점이 이 항목의 논지 그 자체**다.
4. **E2E 워크플로는 아직 러너에서 돌지 않았다.** 원격(`baedeul/pawcket`, private)을 연결해
   `ci`는 실제로 실행됐고 — 첫 실행에서 CI/로컬 Supabase CLI 버전 드리프트를 잡아냈다 —
   `e2e`는 `workflow_dispatch` 대기 상태다. 로컬에서는 `npm run e2e:ios`(5/5)·
   `npm run e2e:android`(6/6)로 워크플로가 부르는 명령을 확인했다.
5. **v0.9가 같은 클래스를 하나 더 확인했다.** `@react-native-google-signin`의
   `errors/errorCodes.js`는 **모듈 평가 시점에** `NativeModule.getConstants()`를 부른다.
   최상위에서 import했다면 네이티브 모듈이 없는 빌드에서 `auth-service`를 읽는 순간
   앱이 실행 즉시 죽고, **typecheck·eslint·vitest는 셋 다 통과한다** — `crypto.randomUUID`와
   정확히 같은 구조다. 이번에는 사전에 피해(캐시하는 lazy 로더) 결함이 되지 않았지만,
   **막은 것은 규칙이 아니라 사람의 주의였다.** 1·2번이 지적한 구조적 공백은 그대로다.
   같은 이유로 취소 코드도 하드코딩하지 않았다 — 네이티브 상수라 플랫폼마다 다르다
   (Android `12501`, iOS `-5`).

---

## G. Design §9 레이어 규칙 (90.0%)

화면·컴포넌트의 supabase 직접 import **0건**. `eslint.config.js` + `ci.yml:21-22`로 강제.

### ⚠️ 잔여 1건

`import/order` 미강제 (eslint-plugin-import가 ESLint 10 미지원이라 보류). 위반 5건은 🔵.

---

## H. Plan FR-01~16 (71.9%, ▼3.1)

### ⚠️ 잔여 9건

FR-01 소셜 로그인 2종(Kakao·Google) · FR-06 streak · **FR-07 오프라인 기록(신규 강등 ✅→⚠️)** ·
FR-11 운영자 대시보드(`apps/admin` 부재 확인) · FR-14 푸시 실발송 · FR-15 care_schedules UI ·
피드 페이지네이션 · 가족 멤버 관리 · 추모 프로필 뷰

**FR-07 — v0.7에서 ⚠️ → ✅.** v0.6에서 오프라인 분기를 처음 실행해 봤고,
그 실행이 결함을 하나 드러냈다. v0.7에서 고치고 자동 흐름으로 완주까지 확인했다.

발견한 결함: **오프라인 완료가 즉시 저장되지 않았다.** `complete()`는 RPC 응답을 기다렸다가
실패했을 때만 큐에 넣는데, React Native의 `fetch`에는 기본 타임아웃이 없다. 기내 모드에서는
TCP 연결 타임아웃이 만료될 때까지(Android 에뮬레이터 실측 약 3분) 프로미스가 매달려 있고,
그동안 기록은 큐에도 서버에도 없다. 그 사이 앱을 종료하면 사용자가 완료로 본 기록이
조용히 사라진다. Design §2.2가 의도한 durability가 아니다.

조치: `routine-service.ts`에 `RPC_TIMEOUT_MS`(8초)와 `withTimeout()`을 두어 응답이 없으면
오프라인으로 간주하고 큐에 넣는다. 시간이 지나 원래 요청이 성공하더라도 같은 멱등키를 쓰므로
서버가 중복을 흡수한다. `flush()`의 재전송에도 같은 상한을 적용했다.
회귀 테스트 4건(`routine-service.test.ts`) — 그중 하나는 "응답이 아예 오지 않는" 경우를
가짜 타이머로 재현한다.

같은 실행에서 하나 더 나왔다: **flush 성공 후 화면이 갱신되지 않았다.** `App.tsx`가
`flush()`만 부르고 쿼리를 무효화하지 않아, `staleTime` 30초와 맞물려 재동기화 결과가
오늘 탭에 반영되지 않았다(서버엔 3건, 화면엔 1/5). 전송에 성공했을 때
`['routine-logs']`를 무효화하도록 고쳤다.

**검증 근거.** `.maestro/flows/06-offline-resync-android.yaml`이 Android 에뮬레이터에서
**2회 연속 완주**했다(38스텝, exit=0). 기내 모드 3건 완료 → 오프라인 배지 3건 →
연결 복구 → flush → 배지 소멸 → **콜드 스타트 후에도 3 / 5**(낙관적 상태도 큐도 없으므로
출처는 서버뿐이며, 멱등키가 동작했다면 6건이 아니라 3건이어야 한다) → 3건 취소 →
`routine_logs=0`으로 시작 상태 복원.

**FR-01·FR-06은 ⚠️ 유지지만 사유가 바뀌었다.** FR-01의 세션 지속은 `auth-storage.ts` +
흐름 02~05의 앱 재시작 통과로 해소됐다.

> **FR-01 — v0.9에서 사유가 다시 바뀌었다.** Apple은 실물 iPhone 통과로 완결됐고,
> Kakao·Google은 "미착수"에서 **"코드 완료, 콘솔 키 대기"**가 됐다. 여전히 ⚠️인 이유는
> 하나다 — **한 번도 실행된 적이 없다.** 키가 없으면 버튼 자체가 렌더되지 않으므로
> 단위 테스트 12건이 검증하는 것은 분기 로직이지 로그인 성공이 아니다.
> 키 배선 + 실기기 통과 시 ✅로 올라가며 총괄은 **+0.5%p(85.6%)**, 🔴은 6건 → 5건이 된다.

FR-06의 v0.3 사유는
"streak 미구현"이었으나 실제로는 기능 전체가 죽어 있었다. 지금은 실행 검증됐고
잔여 갭은 원래 적혀 있던 streak 하나다 — **숫자는 같고 사유가 처음으로 사실과 일치한다.**

> **FR 번호 주의.** Plan 정본(`pawcket.plan.md:74-76`)에서 FR-05는 수명주기(memorial),
> **FR-06이 일일 루틴 체크**, FR-07이 오프라인 기록이다. "완료 취소"는 독립 FR이 없고
> Design §5.2의 Act-4 결정 사항이라 C 카테고리 항목이다.

---

## I. 컨벤션 (88.9%)

### ⚠️ 잔여 2건

Import 순서 위반 5건 · `App.tsx:7` 벤더 타입 직접 import

---

## 🔴 출시 차단 갭 (6건)

v0.2의 8건 중 3건이 해소되고, 신규 1건이 추가됐다.

| # | 갭 | 파일 | 상태 | 조치 |
|:--:|---|---|:--:|---|
| **9** | **환경 분리 (신규)** | `eas.json` · `apps/mobile/.env` · `scripts/preflight-release.mjs` | ⚠️ 부분 | **개발 경로는 해소.** development·development-simulator 프로파일과 로컬 `.env`를 로컬 Supabase 스택(`http://127.0.0.1:54321`)으로 전환했다. 번들에 원격 URL이 0회, 로컬 URL이 2회 포함되는 것으로 검증. preflight에 분리 검사를 추가해 개발↔출시 백엔드가 같아지면 실패한다(회귀 재현으로 확인). **preview도 전용 프로젝트로 분리 완료**(`yuowtahjkfzqhcgqluoi`, ap-northeast-2 서울 — 처리방침 기재와 일치). 4개 프로파일이 3개 백엔드(로컬 / preview / production)로 갈라졌고 preflight 경고도 해소. preview 프로젝트에 **스키마 12개 마이그레이션 + Edge Function 4종 적용 완료**(관리 API 경유, production과 테이블 23·함수 24·트리거 8·정책 34 일치, EF sha256 동일). 두 프로젝트 모두 Apple provider 활성화(`apple=true`, Client IDs `app.pawcket.mobile`) |
| 4 | 루틴 알림 전 경로 미작동 | `push-dispatch/index.ts:21-26` FCM TODO / 마이그레이션 12개에 `cron.schedule` **0건** (`0010:91`의 "0011에 위임" 미이행) | ❌ | Firebase 대기 |
| 5 | E2E 흐름 — 실기기·Android 미검증 | `.maestro/README.md:222-264` | ⚠️ 부분 | **흐름 01~05 시뮬레이터 5/5 완주**(iPhone 15 Pro, iOS 17.0, dev-client, 로컬 스택). 서버 도달까지 대조. OTP는 인증 우회 없이 `otp-server.py`가 DB의 `sha224(email+otp)` 해시를 역산해 해결. **이 실행이 앱 결함 4건을 찾아냈다**(루틴 완료 미도달·세션 미저장·온보딩 Alert 차단·`tabBarButtonTestID`) — 전부 수정. **잔여(v0.9 기준): 실물 기기 흐름 1회, Android 흐름 02~05, 원격(preview) Supabase, CI 실행.** Android 경로는 v0.6·v0.7에서 흐름 01·06으로 개통됐고 CI 워크플로는 v0.8에서 붙었으나 원격이 없어 아직 돌지 않았다. Android는 iOS 속성 제약 때문에 매처를 그대로 옮길 수 없다. **v0.9에서 실물 iPhone 구동 자체는 확인됐다**(Apple 로그인 수동 검증) — 다만 그것은 Maestro 흐름 실행이 아니므로 이 항목은 ⚠️ 유지다 |
| 6 | 소셜 로그인 | Apple 완결 / Kakao·Google 코드 완료·키 대기 | ⚠️ 부분 | **Apple 완결(v0.9).** 구현에 더해 **실물 iPhone에서 로그인 통과를 확인**했다 — 이 갭의 Apple 부분은 코드·provider·실기기 3박자가 모두 닫혔다(v0.4가 "현재 `apple:false`"로 적어둔 것은 낡은 기록이다. #9가 기록한 대로 두 프로젝트 모두 `apple=true`이며, 실기기 통과가 이를 실행으로 재확인한다). **Kakao·Google은 v0.9에서 코드 완료** — `@react-native-seoul/kakao-login`·`@react-native-google-signin/google-signin` 네이티브 SDK로 OIDC idToken을 받아 Apple과 같은 `signInWithIdToken`에 넘긴다. env가 곧 기능 스위치라 키가 없으면 `app.config.ts`가 플러그인을 빼고 버튼도 함께 숨는다(빌드와 UI가 같은 조건). preflight가 세 변수 부재를 출시 차단으로 잡는다. 단위 테스트 12건. **잔여: 콘솔 키 발급 → 배선 → dev-client 재빌드 → 실기기 검증.** 절차는 [social-login-setup.md](../social-login-setup.md) |
| 7 | 계측 실수집 0건 | `eas.json` 전 프로파일 `EXPO_PUBLIC_POSTHOG_KEY` 부재 → `services/analytics.ts:30` 조기 반환 | ⚠️ 부분 | 키 발급 대기. preflight가 감지하나 빌드 경로 미연결이라 실질 게이트 아님 |
| 8 | crash-free 측정 불가 | `eas.json` 전 프로파일 `EXPO_PUBLIC_SENTRY_DSN` 부재 → `lib/sentry.ts:7` 조기 반환 | ⚠️ 부분 | 동일 |

### v0.2에서 해소된 3건

| # | 근거 |
|:--:|---|
| 1 계정 삭제 재인증 | `result.ts:89-103` + `auth-service.ts:103-131` + `ProfileScreen.tsx:162-174`. EF 응답 형태(`account-delete/index.ts:29`)와 정확히 일치. `signOut()` → `App.tsx:39-41` 리스너가 온보딩 복귀 |
| 2 transfer_pet 자기이관 | `0012:24-26`. `create or replace`가 `0005:114` 원본을 덮어써 실효. pgTAP `07` 회귀 |
| 3 마지막 owner 자기삭제 | `0012:45-79` 3분기 트리거. 계정 삭제 cascade는 승계로 흡수, 단독 pet은 `delete_sole_guardian_pets`가 선제거. pgTAP `05` 통과로 회귀 없음 확인 |

---

## CI 첫 실행이 드러낸 것

원격을 연결해 `ci` 워크플로가 처음으로 러너에서 돌았다.
`check` 잡(typecheck·lint·vitest·시크릿 스캔)은 통과했고, `db` 잡에서 세 가지가 나왔다.
**셋 다 로컬에서는 보이지 않던 것들이다.**

| 발견 | 원인 | 상태 |
|---|---|---|
| `supabase start`가 설정 파싱부터 실패 | `setup-cli` 기본 버전이 `config.toml`의 최신 키(`local_smtp`·`oauth_server`·`s3_protocol` 등)를 모른다 | **해소** — 두 워크플로 모두 로컬과 같은 2.112.0으로 고정 |
| 마이그레이션이 `relation "storage.buckets" does not exist`로 실패 | 로컬 컨테이너가 unhealthy하다는 이유로 `[storage] enabled = false`를 **커밋해 뒀다**. 마이그레이션 `0003`이 media 버킷을 만든다 | **해소** — 켠 채로 커밋하고, 로컬은 `supabase start -x storage-api,imgproxy`로 우회 |
| EXIF 통합 테스트가 503 | `[edge_runtime] enabled = false`라 함수가 어디에서도 서빙되지 않는다. `functions serve`는 CI에서 3분을 기다려도 안 올라오고, edge_runtime을 켜면 `supabase start`가 `failed to determine entrypoint`로 죽는다(함수 4개에 `main` 라우터 없음) | **미해소** — `main` 라우터를 만들거나 함수별 `[functions.<name>]` 선언이 필요하다 |

앞의 두 건은 **로컬 우회가 그대로 커밋돼 CI를 막고 있던 사례**다. F 카테고리가 "CI에
붙였지만 아직 돌지 않았다"를 이유로 ✅를 주지 않았던 판단이 옳았음을 보여준다 —
워크플로 파일이 있다는 것과 그것이 도는 것은 다른 상태다.

세 번째는 `ci.yml`에 처음부터 있었으나 **한 번도 실행된 적 없는 스텝**이다.
지금 `db` 잡은 이 스텝에서 빨간불이며, 원인을 드러내는 형태로 실패하도록 고쳐 뒀다.

---

## 신규 발견 (101항목 밖 — v0.2와 비교 가능성 유지)

1. **🔴→⚠️ 환경 분리** — 위 #9. 개발 경로는 해소, preview↔production 공유만 잔존.
2. **🟡 `post_media` 실패 시 고아 게시물** — `feed-service.ts:93-97`이 post를 먼저 커밋하고 `:100-105`에서 media insert가 실패하면 에러만 반환. 미디어 없는 published 게시물과 고아 Storage 객체가 남는다.
3. **🟡 `resetAnalytics`(`services/analytics.ts:45`) 호출자 0** — 로그아웃·재로그인 후에도 PostHog 아이덴티티가 유지돼 공용 기기에서 사용자 간 이벤트가 섞인다.
4. **🟡 피드가 계측·접근성 사각지대** — `FeedScreen.tsx`·`CommentsModal.tsx`의 testID 0·accessibility 0. `♥`·`💬`·`☆`·`신고`가 전부 무라벨 글리프 버튼이고 Maestro 흐름도 없다.
5. **🟡 UI 테스트 0** — F 카테고리에 반영.
6. **🟡 `git show 7ce22fe:.env.example`에 실제 키 잔존** — 현재 파일에서는 제거됐으나 이력에 남아 있다. 회수 여부는 정책 판단.
7. ~~**🔴 `feed-service.ts`의 `user.user!.id` 6건**~~ (v0.4 신규) — **v0.5 해소.** `currentUserId()` 경유로 전환. `settings-service.ts` 2건도 동일.
10. ~~**🟡 flush 후 화면 미갱신**~~ (v0.7 신규) — **v0.7 해소.** `App.tsx`가 `flush()` 뒤 쿼리를 무효화하지 않아 재동기화 결과가 오늘 탭에 반영되지 않았다.
9. ~~**🔴 오프라인 완료가 즉시 저장되지 않는다**~~ (v0.6 신규) — **v0.7 해소.** `RPC_TIMEOUT_MS` 8초 + `withTimeout()`. 회귀 테스트 포함.
8. ~~**🟡 `push.ts`의 무보호 권한 호출**~~ (v0.4 신규) — **v0.5 해소.** `permissionStatus()`는 `Result` 반환으로, `requestPermissionsAsync()`는 try 안으로.

---

## 접근성·계측 진척

- **testID 48개 / accessibility 22개.** 편중이 크다 — `OnboardingScreen`·`ProfileScreen`에 몰려 있고 **`FeedScreen`·`CommentsModal`은 0·0**이다.
- `RoutineCard`는 `accessibilityRole="checkbox"` + `accessibilityState.checked`를 쓰지만,
  **iOS에서 Maestro는 이 값을 `checked` 속성에 반영하지 않는다.** 흐름 02는 앱이 직접 렌더하는
  진행률(`0 / 5 완료`)로 판정한다. 동의 스위치의 `disabled`도 마찬가지다(`enabled=true`로 덤프).
  `selected`는 정상 동작한다. 상세는 `.maestro/README.md:178-199`.
- **태소노미 19/20 발행** — 미발행은 `push_opened` 하나이며, 알림 응답 리스너 자체가 없다(`push.ts`는 권한·토큰만).
- **공통 속성 `app_version`·`locale`·`pet_id` 여전히 0건** — `services/analytics.ts:34-39`가 properties를 그대로 전달하고 super properties를 등록하지 않는다. `report_submitted`에 `tier` 미부착(`feed-service.ts:218`).

---

## 🟡 QA 전 권장 (게이트 1 출시 전)

C·D·F 카테고리의 ⚠️ 항목 전체 + 아래.

~~`crypto.randomUUID()`가 try 밖 + 폴리필 미설치~~ — **해소(`c46d3da`). 이것이 🟡가 아니라 출시 차단급 결함이었다는 것이 v0.4의 핵심 발견이다.** 같은 클래스의 잔여분은 D 카테고리 참조 · `report_submitted`에 `tier` 미부착(`feed-service.ts:218`) · `push_opened` 미발행(응답 리스너 없음) · 공통 속성 `app_version`·`locale`·`pet_id` 전부 미부착(`services/analytics.ts:34-39`) · 접근성 속성 0건(`accessibility*` 전 소스 무매치, Plan §3.2 NFR) · media-ingest가 모든 RPC 실패를 429로 매핑(`media-ingest/index.ts:38-40`)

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
| 계정 삭제 스토어 심사 | ⚠️ | ⚠️ | **서버·클라 재인증 경로 코드 완성.** v0.9에서 "Apple 로그인 부재" 사유는 사라졌다(실기기 통과). 잔여는 **revoke 실행 검증** 하나다 — 실기기에서 Apple 계정으로 로그인한 뒤 계정 삭제까지 완주해 `apple-token-exchange`가 저장한 refresh token으로 revoke가 실제로 나가는지 확인해야 한다. 삭제 완결은 E2E 자동화 밖(취소 경로만) |
| EXIF 제거 QA | ✅ | ✅ | `media-ingest:50-64` + `ci.yml:42-58` 차단 게이트 |
| 이벤트 태소노미 가동 | ❌ | ❌ | 19/20 발행하나 키 부재로 실수집 0 |
| 법무 (24.3·24.4·24.7) | 미확인 | 미확인 | 코드 범위 밖. 법적 문서는 `pawcket-legal.vercel.app`에 배포됐으나 법무 검토 전 DRAFT |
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

1. ~~**`eas.json` 환경 분리**~~ (🔴#9) — 완료
2. ~~**Maestro 1회 실행**~~ (🔴#5) — **완료.** 시뮬레이터 5/5 완주. 총괄이 오르는 대신
   v0.3의 과대 계상이 드러났다. 실기기·Android·CI 연결이 남아 ⚠️ 유지
3. ~~**§6.2 위반 일괄 수정**~~ — **완료(v0.5).** 8개 지점 전부 수정, `services/session.ts` 신설,
   서비스 계층 non-null 단언 금지 규칙 추가. D 78.6→85.7, 총괄 +0.5%p.
   (gap-detector가 예상한 D 92.9%는 오산이었다 — §6.2 한 항목만 ✅로 돌아오므로 85.7%가 맞다.
   92.9%가 되려면 큐 드롭 알림이나 백오프 중 하나를 더 해야 한다)
4. **오프라인 분기 실행 검증** (H FR-07 ⚠️→✅, +0.5%p) — Maestro iOS로는 불가.
   ① Android에서 `setAirplaneMode` 흐름 추가 ② iOS 수동 QA 1회 중 택일.
   ①이면 Android 미검증 해소와 F의 Maestro 항목까지 함께 올라간다
5. **Maestro를 CI에 연결 + `no-restricted-globals` 규칙 추가** — 4번과 묶어서.
   규칙이 없으면 이번 결함 클래스가 그대로 재발한다
6. **streak 구현** (C·H 동시, +1.0%p) — `routine_logs`에 데이터가 있어 서버 작업이 작다
7. **`resetAnalytics` 로그아웃 배선** · **`post_media` 보상 처리**
8. ~~**Kakao·Google 구현**~~ (🔴#6) — **코드 완료(v0.9).** 남은 것은 개발이 아니라
   콘솔 작업이다 → [social-login-setup.md](../social-login-setup.md)

**v0.9에서 최단 경로의 성격이 바뀌었다.** v0.3 이래 "90% 게이트에는 FCM+cron 또는
Kakao/Google 중 최소 하나가 필요하다"가 결론이었고, 둘 다 **외부 계정에 막힌 개발 과제**였다.
지금 소셜 2종은 개발이 끝났고 **콘솔 키 발급 → 배선 → 재빌드 → 실기기 1회**만 남았다.
Firebase 프로젝트를 새로 파고 FCM 발송·cron 스케줄을 구현하는 #4보다 도달 비용이 훨씬 작다.

다만 **소셜 2종만으로 90%에 닿지는 않는다.** FR-01 하나가 ✅로 올라가 85.6%다.
90%까지는 4~7과 #4가 여전히 필요하다 — 바뀐 것은 순서지 총량이 아니다.

---

## 미확인 영역 (판정에서 제외)

- **실물 기기 E2E 흐름** — 앱 구동과 Apple 로그인은 v0.9에서 실물 iPhone으로 확인됐으나,
  Maestro 흐름은 여전히 시뮬레이터(iPhone 15 Pro, iOS 17.0)·Android 에뮬레이터만이다
- **Kakao·Google 로그인 실행** — 코드만 있고 한 번도 실행되지 않았다(콘솔 키 대기).
  카카오톡 앱 전환은 `LSApplicationQueriesSchemes` 주입까지만 확인됐고 실제 전환은 미검증
- **원격(preview) Supabase 대상 E2E** — 로컬 스택으로만 돌렸다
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
| 0.9 | 2026-08-10 | Apple 실기기 검증 + Kakao·Google 구현 — **85.1%** (변동 없음). Apple 로그인이 **실물 iPhone에서 통과**해 🔴#6의 Apple 부분이 완결됐고, v0.4의 "현재 `apple:false`" 기록이 낡은 것임을 확인했다. Kakao·Google은 네이티브 SDK(OIDC idToken → `signInWithIdToken`)로 **코드 완료**하고 `app.json` → `app.config.ts`로 옮겨 env 조건부 플러그인 구성을 만들었다 — 키가 없으면 플러그인도 버튼도 함께 빠지므로 키 없는 dev-client·CI 경로가 그대로 산다. preflight에 세 변수 추가, 단위 테스트 12건(57 → 69). **총괄은 움직이지 않는다** — Kakao·Google은 실행 검증 0건이고, "코드가 있다"는 이 문서에서 ✅의 근거가 아니다(v0.3의 교훈). 부수적으로 `google-services.json` 전제가 소멸했다(플러그인 `iosUrlScheme` 모드는 Firebase 비의존). F에 신규 관찰 1건 — `errorCodes.js`의 import-time 네이티브 접근이 `crypto.randomUUID`와 같은 클래스이며 정적 검사 3종을 모두 통과한다 | 메인 세션 실행 + 사용자 실기기 확인 |
| 0.8 | 2026-08-10 | E2E를 CI에 연결 — `scripts/e2e.sh`(로컬·CI 공용) + `npm run e2e:{ios,android}` + `.github/workflows/e2e.yml`(수동·야간·`e2e` 라벨 PR, Android 에뮬레이터). `otp-server.py`에 `DATABASE_URL` 경로와 `/health` 추가, `reset-app-session.sh`에 Android 지원 추가. 로컬에서 두 npm 스크립트 모두 통과 확인(iOS 5/5, Android 2/2). **워크플로 자체는 git 원격이 없어 실행하지 못했다** — F의 Maestro 항목은 그래서 ⚠️ 유지. Match Rate 변동 없음(85.1%) | 메인 세션 실행 |
| 0.7 | 2026-08-10 | 오프라인 durability 수정 + 흐름 06 완주 — **85.1%** (▲0.4). v0.6이 찾은 🔴(오프라인 완료가 약 3분간 유실 가능)을 `RPC_TIMEOUT_MS` 8초로 해소하고 회귀 테스트 4건 추가. 같은 실행에서 flush 후 쿼리 미무효화도 발견·수정. 흐름 06이 Android에서 2회 연속 완주(38스텝)해 **FR-07 ⚠️ → ✅**. 공유 코드를 건드렸으므로 iOS 01~05도 재실행해 5/5 재확인. typecheck·eslint 클린, vitest 57 통과 | 메인 세션 실행 |
| 0.6 | 2026-08-10 | Android 경로 개통 — 에뮬레이터에서 흐름 01 완주, **FR-07 오프라인 재동기화를 처음으로 실행 검증**(기내 모드 4건 → 큐 적재 → flush → `routine_logs=4`). v0.4가 강등 근거로 삼은 "오프라인 분기 실행 이력 0"은 해소. 다만 **신규 🔴 발견** — RN fetch에 타임아웃이 없어 오프라인 완료가 약 3분간 어디에도 저장되지 않고, 그 사이 앱 종료 시 유실된다. 흐름 06은 작성·타임아웃 실측 반영했으나 자동 완주 미확인이라 FR-07은 ⚠️ 유지. Match Rate 변동 없음(84.7%) | 메인 세션 실행 |
| 0.5 | 2026-08-09 | §6.2 위반 일괄 수정 반영 — **84.7%** (▲0.5). 전면 재스캔이 아니라 해당 항목만 갱신. `feed-service` 6·`settings-service` 2·`push.ts` 2·`routine-service` 4 지점 수정, `services/session.ts` 신설(`currentUserId`, 401/403↔네트워크 구분), 서비스 계층 한정 `no-non-null-assertion` 규칙 추가(위반 주입으로 동작 확인), `vitest.config.ts`에 `@` alias 추가해 서비스 계층 테스트 가능해짐. typecheck·eslint 클린, vitest 53 통과, Maestro 5/5 재통과 | 메인 세션 |
| 0.4 | 2026-08-09 | **처음으로 실행 근거 기반 산정** — Maestro 흐름 5개를 시뮬레이터에서 완주시켜 판정. **84.2%** (101항목, ▼0.9). 기능은 후퇴하지 않았고 오히려 앱이 처음 동작하게 됐으나, v0.3이 선반영해 둔 크레딧이 회수됐다(v0.3 실제 추정 79.2% → 84.2%, 실질 +5.0%p). 실행이 앱 결함 4건을 찾아냈고 그중 루틴 완료(FR-06)는 온라인·오프라인 경로가 **둘 다** 죽어 있던 출시 차단급이었다. D 85.7→78.6(§6.2 위반이 4개 서비스 파일에 잔존), H 75.0→71.9(FR-07 오프라인 분기 실행 이력 0으로 강등). #5는 실기기·Android 미검증이라 ⚠️ 유지. Plan FR 번호 오기(FR-05↔FR-06) 정정 | gap-detector + 메인 세션 실행·코드 재확인 |
