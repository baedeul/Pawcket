# lobit E2E (Maestro)

게이트 1 출시 판정에 필요한 사용자 흐름 5개를 다룬다.
pgTAP은 DB 계약을, vitest는 순수 로직을 덮는다. 여기서는 **탭 → 서버 → 화면 재반영**처럼
그 둘이 구조적으로 덮을 수 없는 경로만 검증한다.

> **현재 상태: 부분 검증.** 선택자와 조작 메커니즘은 시뮬레이터에서 실제로 실행해 확인했다.
> 흐름 5개의 전 구간은 테스트 계정이 없어 아직 완주하지 못했다. 아래 "검증 현황"을 볼 것.

## 흐름 목록

| 파일 | 흐름 | 시작 상태 | 종료 상태 | 반복 실행 |
|---|---|---|---|---|
| `01-onboarding-signup.yaml` | 신규 가입 → 반려동물 등록 → 오늘 탭 | 계정 없음 | 계정 + pet + 루틴 5종 | 초기화 필요 |
| `02-routine-complete-undo.yaml` | 루틴 완료 → 완료 취소 | 루틴 미완료 | 루틴 미완료 (복원) | 무제한 |
| `03-consent-toggle.yaml` | 선택 동의 on → off | 마케팅 동의 off | 마케팅 동의 off (복원) | 무제한 |
| `04-account-delete-guard.yaml` | 계정 삭제 진입 → 취소 | 로그인 상태 | 로그인 상태 (비파괴) | 무제한 |
| `05-family-invite.yaml` | 가족 초대 코드 발급 | pet 1마리 이상 | 초대 1건 추가 | 1일 5회 |

흐름 2~5는 흐름 1이 만든 세션을 이어 쓴다. 전체를 순서대로 돌리는 것을 기준으로 작성했다.

## 사전 준비

### 1. Maestro 설치 + JDK 17 이상

```bash
curl -Ls "https://get.maestro.mobile.dev" | bash
```

Maestro 2.x는 **Java 17 이상**을 요구한다. 시스템 기본이 그보다 낮으면
`JAVA_HOME`을 지정해 실행한다.

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@21
export PATH="$JAVA_HOME/bin:$HOME/.maestro/bin:$PATH"
```

> Homebrew formula(`mobile-dev-inc/tap/maestro`) 경로는 Command Line Tools 갱신을 요구해
> `sudo`가 필요하다. 위 공식 스크립트는 `$HOME/.maestro`에만 설치하므로 그 제약이 없다.
> 참고로 `brew install maestro`는 **동명의 무관한 cask**(runmaestro.ai)를 설치하니 쓰지 말 것.

### 2. 빌드 설치 — preview 권장

Maestro는 설치된 앱을 조작한다. Expo Go로는 안 되고 dev-client 또는 preview 빌드가 필요하다.

**회귀 실행에는 preview 빌드를 권장한다.** dev-client는 콜드 스타트마다
개발 서버 런처 또는 개발자 메뉴를 먼저 띄우고 번들 다운로드에 10초 이상 걸린다.
`subflows/dev-client-ready.yaml`이 이 상황을 흡수하도록 만들어 뒀지만,
번들이 내장된 preview 빌드가 훨씬 빠르고 안정적이다.

```bash
cd apps/mobile && eas build --profile development-simulator --platform ios
```

빌드 산출물을 시뮬레이터에 설치한 뒤 `npm start`로 dev 서버를 띄워 둔다.

### 3. Supabase 테스트 OTP 설정

흐름 1은 이메일 OTP를 통과해야 한다. 실제 메일함을 자동화하지 않도록,
Supabase 대시보드에서 **Authentication → Sign In / Providers → Email → Test OTP**에
`E2E_EMAIL`과 고정 코드를 등록한다. 이 설정은 해당 주소에만 적용된다.

> 인증 우회 코드는 앱에 넣지 않았다. 테스트 계정도 실제 로그인 경로를 그대로 통과한다.

## 환경변수

파일에 값을 하드코딩하지 않는다. 전부 실행 시점에 주입한다.

| 변수 | 용도 | 예시 |
|---|---|---|
| `MAESTRO_APP_ID` | 대상 앱 번들 ID | `app.lobit.mobile` |
| `E2E_EMAIL` | 테스트 계정 이메일 (Supabase Test OTP에 등록한 주소) | `e2e@lobit.test` |
| `E2E_OTP` | Test OTP에 등록한 고정 코드 | — |
| `E2E_HANDLE` | 가입 시 사용할 핸들 | `e2etester` |
| `E2E_PET_NAME` | 등록할 반려동물 이름 | `테스트견` |
| `DATABASE_URL` | 초기화 스크립트 대상 DB | 로컬 또는 스테이징 |

`MAESTRO_APP_ID`의 실제 값은 `apps/mobile/app.json`의 `ios.bundleIdentifier` /
`android.package`를 따른다.

## 실행

```bash
export MAESTRO_APP_ID=... E2E_EMAIL=... E2E_OTP=... E2E_HANDLE=... E2E_PET_NAME=...
maestro test .maestro/flows
```

개별 흐름만:

```bash
maestro test .maestro/flows/02-routine-complete-undo.yaml
```

작성 중 선택자를 확인할 때는 다음으로 화면 계층을 들여다본다.

```bash
maestro studio
```

## 테스트 데이터 초기화

흐름 1은 계정이 없는 상태에서만 성립한다. 회귀를 돌리기 전에 실행한다.

```bash
psql "$DATABASE_URL" -v email="'e2e@lobit.test'" -f .maestro/reset-test-data.sql
```

로컬 스택을 쓴다면:

```bash
docker exec -i supabase_db_lobit psql -U postgres -d postgres -v email="'e2e@lobit.test'" < .maestro/reset-test-data.sql
```

스크립트는 지정한 이메일 계정만 지운다. 단독 보호 pet은 `delete_sole_guardian_pets`로,
나머지는 FK cascade로 정리하며, 흐름 5를 같은 날 다시 돌릴 수 있도록
`rate_limit_events`도 비운다.

> **운영 프로젝트에 실행하지 말 것.** 복구되지 않는다.

## 선택자 규칙

- **ID 우선.** 모든 조작과 상태 확인은 `testID`로 한다.
- **텍스트 매칭은 보조로만.** 코드에 리터럴로 박혀 있고 값이 변하지 않는 문구에 한정한다
  (`완료 · 탭해서 취소`, `0 / 5 완료` 등).
- **완료·선택 상태는 `checked` / `selected`로 읽는다.** testID에 상태를 인코딩하지 않는다.
  루틴 카드는 `accessibilityRole="checkbox"` + `accessibilityState.checked`,
  종 선택 칩은 `accessibilityRole="radio"` + `accessibilityState.selected`를 쓴다.
- **testID와 accessibilityLabel은 용도가 다르다.** testID는 자동화용 불변 키(영문 코드),
  accessibilityLabel은 스크린리더가 읽는 사람 대상 문구(한국어)다. 서로 값을 공유하지 않는다.

### 네이티브 Alert의 한계

React Native의 `Alert`는 OS 다이얼로그로 렌더되어 `testID`를 붙일 수 없다.
따라서 아래 세 지점은 불가피하게 고정 문구 매칭을 쓴다.

| 흐름 | 문구 | 위치 |
|---|---|---|
| 02 | `취소하기` | `TodayScreen.tsx` onUndo |
| 04 | `계정을 삭제할까요?` · `게시물 남기고 삭제` · `전부 삭제` · `취소` | `ProfileScreen.tsx` |
| 05 | `초대 코드` · `OK` | `ProfileScreen.tsx` PetRow |

이 문구를 바꾸면 해당 흐름을 함께 고쳐야 한다.

## 검증 현황

### 실행으로 확인한 것 (iPhone 15 Pro 시뮬레이터, iOS 17.0)

- **testID가 `resource-id`로 노출된다.** 계층 덤프에서 `onboarding-email-input`·
  `onboarding-login-submit` 확인.
- **RN `Button`의 testID가 내부 `Text`가 아니라 터치 대상에 붙는다.** 가장 불확실했던 항목이며
  `tapOn: {id: ...}`으로 실제 탭이 성공했다.
- **testID와 accessibilityLabel이 분리돼 나온다.** 이메일 입력란이
  `resource-id: onboarding-email-input` + `accessibilityText: 이메일 주소`로 각각 잡힌다.
- `assertVisible`(id) · `tapOn`(id) · `inputText` · `hideKeyboard` · `enabled:` 매처 ·
  조건부 `runFlow`(`when: visible`) · subflow 참조가 모두 동작한다.
- `subflows/dev-client-ready.yaml`이 콜드 스타트의 개발자 메뉴를 걷어내고
  앱 화면까지 진입시킨다.

### 실행으로 드러나 고친 것

| 문제 | 원인 | 조치 |
|---|---|---|
| `launchApp` 후 앱 selector가 안 보임 | dev-client가 개발 서버 런처·개발자 메뉴를 먼저 띄움 | `subflows/dev-client-ready.yaml` preamble 추가 |
| 흐름 01이 런처에서 멈춤 | `clearState: true`가 dev-client의 **저장된 개발 서버 주소까지 삭제** | `clearState` 제거, 로그인 상태면 UI로 로그아웃하는 조건부 블록으로 대체 |

### 아직 확인하지 못한 것

**흐름 5개 중 어느 것도 끝까지 완주하지 못했다.** Supabase Test OTP를 등록한 테스트 계정이 없어
로그인 이후 구간에 진입할 수 없다. 구체적으로:

- `checked:` / `selected:` 매처가 `RoutineCard`·종 선택 칩의 `accessibilityState`를 실제로 읽는지
  (계층 덤프로는 속성 존재만 확인, 로그인 상태의 화면에서 미검증)
- `FlatList` 가상화로 `routine-card-4`가 초기 화면 밖에 있을 가능성.
  실패하면 해당 `assertVisible` 앞에 `scrollUntilVisible`을 넣어야 한다.
- 네이티브 Alert 버튼 라벨(특히 `OK`)의 실제 표기. iOS 로케일에 따라 `확인`일 수 있다.
- 흐름 간 세션 유지
- 흐름 05의 1일 5회 레이트리밋 실동작

또한 자동화 범위 밖으로 남긴 것:

- **계정 삭제 완결과 AUTH_REVERIFY 재로그인 안내.** 10분 초과 세션에서만 발생하고
  삭제가 되돌릴 수 없어 수동 QA로 남긴다. 절차: 로그인 후 10분 이상 대기 →
  프로필 → 계정 삭제 → 전부 삭제 → "다시 로그인이 필요해요" 안내와
  "다시 로그인" 버튼 동작 확인.
- **오프라인 재동기화.** Maestro의 기내 모드 제어는 Android 전용이다.
  iOS는 수동 QA(기내 모드 → 루틴 3건 완료 → 해제 → 오프라인 배지 소멸·서버 반영) 필요.
- **루틴 동시 완료 경합.** 기기 2대를 동시에 조작해야 해 Maestro 단독으로는 재현 불가.
  pgTAP `02_routine_concurrency.test.sql`이 DB 계층을 덮고 있고,
  UI 안내("○○님이 먼저 완료했어요")는 수동 QA 대상이다.
