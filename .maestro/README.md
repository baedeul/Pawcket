# lobit E2E (Maestro)

게이트 1 출시 판정에 필요한 사용자 흐름 5개를 다룬다.
pgTAP은 DB 계약을, vitest는 순수 로직을 덮는다. 여기서는 **탭 → 서버 → 화면 재반영**처럼
그 둘이 구조적으로 덮을 수 없는 경로만 검증한다.

> **현재 상태: 5개 흐름 전부 완주.** iPhone 15 Pro 시뮬레이터(iOS 17.0) + dev-client 빌드 +
> 로컬 Supabase 스택 기준이다. **실물 기기와 Android에서는 아직 돌리지 않았다.**
> 아래 "검증 현황"을 볼 것.

## 흐름 목록

| 파일 | 흐름 | 시작 상태 | 종료 상태 | 반복 실행 |
|---|---|---|---|---|
| `01-onboarding-signup.yaml` | 신규 가입 → 반려동물 등록 → 오늘 탭 | 계정 없음 | 계정 + pet + 루틴 5종 | 초기화 필요 |
| `02-routine-complete-undo.yaml` | 루틴 완료 → 완료 취소 | 루틴 미완료 | 루틴 미완료 (복원) | 무제한 |
| `03-consent-toggle.yaml` | 필수 동의 잠금 확인 + 선택 동의 on → off | 마케팅 동의 off | 마케팅 동의 off (복원) | 무제한 |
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

dev-client로 돌린다면 `npm start`로 Metro를 띄워 둔다.

### 3. 이메일 OTP — 로컬 스택은 OTP 서버를 쓴다

흐름 1은 이메일 OTP를 통과해야 한다. 인증 우회 코드는 앱에 넣지 않았고,
테스트 계정도 실제 로그인 경로를 그대로 통과한다.

**원격 프로젝트**라면 대시보드의 **Authentication → Sign In / Providers → Email → Test OTP**에
`E2E_EMAIL`과 고정 코드를 등록하면 된다. 이 설정은 해당 주소에만 적용된다.

**로컬 스택에는 그 설정이 없다.** Supabase CLI 2.112의 `config.toml`은
`[auth.email.test_otp]`를 지원하지 않는다(SMS 쪽 `GOTRUE_SMS_TEST_OTP`만 있다).
그래서 코드를 DB에서 직접 꺼내는 작은 서버를 둔다.

```bash
python3 .maestro/otp-server.py    # 127.0.0.1:8474, 백그라운드로 띄워 둔다
curl -s http://127.0.0.1:8474/health
```

GoTrue는 OTP를 평문이 아니라 `sha224(email + otp)`로 저장한다.
서버는 `auth.users.recovery_token`의 해시를 읽어 6자리 후보 100만 개를 맞춰 본다(0.3초 안팎).
흐름 01은 `scripts/get-otp.js`(Maestro `runScript`)로 이 서버에서 코드를 받아 입력한다.

> 로컬 개발 DB 전용이다. 원격 프로젝트에는 붙이지 말 것 — 애초에 service role 접근이 없으면
> 동작하지도 않는다.

## 환경변수

파일에 값을 하드코딩하지 않는다. 전부 실행 시점에 주입한다.

| 변수 | 용도 | 기본값 | 예시 |
|---|---|---|---|
| `MAESTRO_APP_ID` | 대상 앱 번들 ID | 없음 (필수) | `app.lobit.mobile` |
| `E2E_EMAIL` | 테스트 계정 이메일 | `e2e@lobit.test` | — |
| `E2E_HANDLE` | 가입 시 사용할 핸들 | `e2etester` | — |
| `E2E_PET_NAME` | 등록할 반려동물 이름 | `테스트견` | — |

흐름 파일에 `env:` 블록을 두지 않는다. `E2E_EMAIL: ${E2E_EMAIL}` 같은 자기 참조는
치환되지 않고 문자열 그대로 입력돼 서버가 `invalid format`으로 거절한다(실행으로 확인).
기본값은 각 흐름의 `${E2E_HANDLE ?: 'e2etester'}` 형태로 흐름 안에 둔다.

`MAESTRO_APP_ID`의 실제 값은 `apps/mobile/app.json`의 `ios.bundleIdentifier` /
`android.package`를 따른다.

## 실행

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@21
export PATH="$JAVA_HOME/bin:$HOME/.maestro/bin:$PATH"

# 1) 데이터·세션 초기화 (아래 절 참조)
docker exec -i supabase_db_lobit psql -U postgres -d postgres \
  -v email=e2e@lobit.test < .maestro/reset-test-data.sql
./.maestro/reset-app-session.sh app.lobit.mobile

# 2) OTP 서버
python3 .maestro/otp-server.py &

# 3) 흐름 실행 — 순서대로
for f in 01-onboarding-signup 02-routine-complete-undo 03-consent-toggle \
         04-account-delete-guard 05-family-invite; do
  maestro test ".maestro/flows/$f.yaml" \
    -e MAESTRO_APP_ID=app.lobit.mobile -e E2E_EMAIL=e2e@lobit.test
done
```

`maestro test .maestro/flows`로 디렉터리를 통째로 넘기면 순서가 보장되지 않으니
위처럼 하나씩 돌린다.

작성 중 선택자를 확인할 때는 화면 계층을 직접 들여다본다.

```bash
maestro hierarchy
```

## 테스트 데이터 초기화

### DB

흐름 1은 계정이 없는 상태에서만 성립한다. 회귀를 돌리기 전에 실행한다.

```bash
psql "$DATABASE_URL" -v email=e2e@lobit.test -f .maestro/reset-test-data.sql
```

로컬 스택을 쓴다면:

```bash
docker exec -i supabase_db_lobit psql -U postgres -d postgres \
  -v email=e2e@lobit.test < .maestro/reset-test-data.sql
```

`-v email=` 값에 따옴표를 씌우지 않는다. 스크립트가 `set_config`로 세션에 실어
`DO` 블록 안에서 `current_setting()`으로 읽기 때문이다
(psql의 `:'email'`은 `do $$ ... $$` 본문 안에서 치환되지 않는다).

스크립트는 지정한 이메일 계정만 지운다. 단독 보호 pet은 `delete_sole_guardian_pets`로,
나머지는 FK cascade로 정리하며, 흐름 5를 같은 날 다시 돌릴 수 있도록
`rate_limit_events`도 비운다.

> **운영 프로젝트에 실행하지 말 것.** 복구되지 않는다.

### 앱 세션

DB만 비우면 부족하다. 앱은 로그인 세션을 기기 SQLite에 들고 있어
(`lib/auth-storage.ts`) 계정이 사라진 뒤에도 그대로 복원한다. 그러면 흐름 01이
로그인 화면 대신 프로필 화면에서 시작해 실패한다.

```bash
./.maestro/reset-app-session.sh app.lobit.mobile
```

`clearState: true`를 쓰지 않는 이유: dev-client의 **저장된 개발 서버 주소까지** 지워
앱 대신 런처가 뜬다(실행으로 확인). 그래서 인증 DB 파일만 골라서 지운다.

## 선택자 규칙

- **ID 우선.** 모든 조작과 상태 확인은 `testID`로 한다.
- **텍스트 매칭은 보조로만.** 코드에 리터럴로 박혀 있고 값이 변하지 않는 문구에 한정한다
  (`0 / 5 완료`, `초대 코드` 등). 요소를 찾는 데 쓰지 않고, id로 좁힌 요소의 상태를
  확인하는 데만 쓴다.
- **testID와 accessibilityLabel은 용도가 다르다.** testID는 자동화용 불변 키(영문 코드),
  accessibilityLabel은 스크린리더가 읽는 사람 대상 문구(한국어)다. 서로 값을 공유하지 않는다.
- **testID에 상태를 인코딩하지 않는다.** 상태는 접근성 속성으로 읽는다 — 단, iOS에서는
  아래 제약이 있다.

### iOS에서 `checked` · `enabled` 매처가 통하지 않는다

Maestro가 iOS 계층 덤프에 채우는 `checked` / `enabled` 속성은 RN의
`accessibilityState.checked` / `disabled`를 **반영하지 않는다**. 실행으로 확인한 값:

| 요소 | 실제 상태 | Maestro 속성 | 상태가 실린 곳 |
|---|---|---|---|
| `routine-card-0` (완료됨) | checked | `checked=false` | `text='checkbox, checked'` |
| `consent-switch-tos` (필수·잠김) | disabled | `enabled=true` | `text='1'` (1=켜짐, 0=꺼짐) |
| `onboarding-species-dog` | selected | `selected=true` ✅ | — |

그래서 `checked:` / `enabled:` 대신 이렇게 쓴다. `selected:`는 정상 동작하므로 그대로 쓴다.

- **루틴 완료 여부** → `today-progress`의 `0 / 5 완료` ↔ `1 / 5 완료`.
  앱이 직접 렌더하는 값이라 서버 왕복 결과를 그대로 보여준다.
  카드 단위 확인이 필요하면 `id: routine-card-0` + `text: 'checkbox, checked'`
  (RN이 role·state를 iOS 접근성 값으로 직렬화한 문자열이지 화면 문구가 아니다).
- **스위치 on/off** → `id: consent-switch-*` + `text: '1'` / `'0'`.
- **필수 동의 잠금** → 눌러 보고 값이 그대로인지 확인한다(속성으로는 확인 불가).

`RoutineCard`의 안쪽 문구(`완료 · 탭해서 취소`)로는 확인할 수 없다.
카드가 `accessibilityLabel`을 가진 **단일 접근성 요소**라 자식 `Text`가 계층에 올라오지 않는다.

### 네이티브 Alert의 한계

React Native의 `Alert`는 OS 다이얼로그로 렌더되어 `testID`를 붙일 수 없다.
게다가 **계층 덤프에 잡히지 않으면서 화면 전체의 터치를 가로챈다** — `tapOn`은
`COMPLETED`로 보고되는데 화면이 바뀌지 않는 형태로 실패한다.

| 흐름 | 문구 | 위치 |
|---|---|---|
| 02~05 | `루틴 알림을 켤까요?` · `나중에` | `TodayScreen.tsx` 푸시 권한 프롬프트 |
| 02 | `잠시 후 취소할 수 있어요` · `OK` | `TodayScreen.tsx` onUndo 가드 |
| 02 | `취소하기` | `TodayScreen.tsx` onUndo 확인 |
| 04 | `계정을 삭제할까요?` · `게시물 남기고 삭제` · `전부 삭제` · `취소` | `ProfileScreen.tsx` |
| 05 | `초대 코드` · `OK` | `ProfileScreen.tsx` PetRow |

이 문구를 바꾸면 해당 흐름을 함께 고쳐야 한다. 기본 버튼 라벨은 시뮬레이터가
한국어 로케일이어도 `OK`다(실행으로 확인).

푸시 권한 프롬프트는 `subflows/dismiss-push-prompt.yaml`이 닫는다.
**탭바를 기다린 다음에** 호출해야 한다 — Alert은 `TodayScreen`이 마운트된 뒤에야 뜨므로
그전에 조건을 검사하면 헛친다.

## 검증 현황

### 완주 (iPhone 15 Pro 시뮬레이터, iOS 17.0, dev-client + 로컬 Supabase)

5개 흐름 모두 초기화된 상태에서 순서대로 통과한다. 서버 도달까지 확인한 항목:

- 흐름 01 — 가입 후 `users=1 / profiles=1 / pets=1 / pet_routines=5`
- 흐름 02 — kong 로그에 `rpc/complete_routine` 1회, `rpc/undo_routine` 1회,
  종료 후 `routine_logs=0` (시작 상태 복원)
- 흐름 03 — 필수 동의는 눌러도 `granted=true` 유지, 마케팅은 on→off 왕복
- 흐름 05 — 초대 코드 발급, 1일 5회 제한 안에서 반복 가능

### E2E가 찾아낸 앱 결함 (모두 수정함)

| 결함 | 증상 | 원인 | 조치 |
|---|---|---|---|
| 세션이 저장되지 않음 | 앱을 껐다 켜면 매번 로그인 | `persistSession: true`인데 `storage` 미지정 → 메모리에만 남음 | `lib/auth-storage.ts` (expo-sqlite) 추가 |
| 온보딩 중 터치가 안 먹음 | 프로필 단계에서 모든 입력 무반응 | `hasProfile === false`라 조회 전에 MainTabs가 잠깐 뜨고 → TodayScreen이 권한 Alert을 띄워 온보딩을 덮음 | `App.tsx`를 `hasProfile !== true`로 |
| 탭 testID가 안 붙음 | `tab-*` 선택자 미노출 | `tabBarTestID`는 Navigation v6 옵션 | v7의 `tabBarButtonTestID`로 |
| **루틴 완료가 서버에 기록되지 않음** | 화면은 완료로 바뀌는데 `routine_logs`에 행이 없고 요청 자체가 없음 | `crypto.randomUUID()` — RN/Hermes에 전역 `crypto`가 없고 `expo/winter`도 채워주지 않는다. `try` 밖이라 `complete()`가 거부된 프로미스가 되고 Alert도 큐 적재도 건너뜀 | `lib/uuid.ts`의 `newIdempotencyKey()` (폴백 포함) |

마지막 항목은 **핵심 루프(FR-06 일일 루틴 체크) 전체가 동작하지 않던 출시 차단급 결함**이다.
vitest는 Node에 `crypto.randomUUID`가 있어 통과했고, 실행해 보고서야 드러났다.

### 실행 환경에서 겪은 것

- **XCUITest 드라이버가 죽는다.** 여러 흐름을 연속으로 돌리면
  `Device became unreachable during inputText`로 흐름이 조용히 멈춘다
  (FAILED도 남지 않는다). 시뮬레이터를 재부팅하면 복구된다.
  실패가 이 형태면 `~/.maestro/tests/<최근>/maestro.log`에서 `Transport unreachable`을 찾아볼 것.
- **시뮬레이터 재부팅 직후** dev-client가 `This is the developer menu` 안내 시트를 한 번 더 띄운다.
  `Close`가 없고 `Continue`만 있어 `dev-client-ready.yaml`이 따로 처리한다.
- **완료 직후에는 취소가 열리지 않는다.** 화면의 `1 / 5 완료`는 낙관적 반영이라
  서버 로그가 도착하기 전일 수 있고, 그 상태에서 카드를 누르면 확인 다이얼로그 대신
  가드 Alert이 뜬다. 설계대로의 동작이라 흐름 02가 `retry`로 기다린다.

### 아직 확인하지 못한 것

- **실물 기기.** 위 결과는 전부 시뮬레이터다. preview 빌드로 실기기 1회 완주가 남아 있다.
- **Android.** 흐름·선택자는 공용이지만 한 번도 돌리지 않았다.
  위 iOS 속성 제약(`checked`/`enabled`)은 Android에서 반대로 동작할 수 있어
  `text: '1'` 같은 매처는 그대로 통하지 않을 가능성이 높다.
- **원격(preview) Supabase 대상 실행.** 지금까지는 로컬 스택만 썼다.

자동화 범위 밖으로 남긴 것:

- **계정 삭제 완결과 AUTH_REVERIFY 재로그인 안내.** 10분 초과 세션에서만 발생하고
  삭제가 되돌릴 수 없어 수동 QA로 남긴다. 절차: 로그인 후 10분 이상 대기 →
  프로필 → 계정 삭제 → 전부 삭제 → "다시 로그인이 필요해요" 안내와
  "다시 로그인" 버튼 동작 확인.
- **오프라인 재동기화.** Maestro의 기내 모드 제어는 Android 전용이다.
  iOS는 수동 QA(기내 모드 → 루틴 3건 완료 → 해제 → 오프라인 배지 소멸·서버 반영) 필요.
- **루틴 동시 완료 경합.** 기기 2대를 동시에 조작해야 해 Maestro 단독으로는 재현 불가.
  pgTAP `02_routine_concurrency.test.sql`이 DB 계층을 덮고 있고,
  UI 안내("○○님이 먼저 완료했어요")는 수동 QA 대상이다.
