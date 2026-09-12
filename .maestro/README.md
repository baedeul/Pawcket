# Pawcket E2E (Maestro)

게이트 1 출시 판정에 필요한 사용자 흐름 5개를 다룬다.
pgTAP은 DB 계약을, vitest는 순수 로직을 덮는다. 여기서는 **탭 → 서버 → 화면 재반영**처럼
그 둘이 구조적으로 덮을 수 없는 경로만 검증한다.

> **현재 상태: iOS 01~05 완주, Android 01~06 완주.**
> 시뮬레이터(iOS 17.0)·에뮬레이터(Android 15) + dev-client + 로컬 Supabase 기준이다.
> 흐름 06(오프라인 재동기화)은 Android 전용이다.
> **실물 기기에서는 돌리지 않았다.** 아래 "검증 현황"을 볼 것.

## 흐름 목록

| 파일 | 흐름 | 시작 상태 | 종료 상태 | 반복 실행 |
|---|---|---|---|---|
| `01-onboarding-signup.yaml` | 신규 가입 → 반려동물 등록 → 오늘 탭 | 계정 없음 | 계정 + pet + 루틴 5종 | 초기화 필요 |
| `02-routine-complete-undo.yaml` | 루틴 완료 → 완료 취소 | 루틴 미완료 | 루틴 미완료 (복원) | 무제한 |
| `03-consent-toggle.yaml` | 필수 동의 잠금 확인 + 선택 동의 on → off | 마케팅 동의 off | 마케팅 동의 off (복원) | 무제한 |
| `04-account-delete-guard.yaml` | 계정 삭제 진입 → 취소 | 로그인 상태 | 로그인 상태 (비파괴) | 무제한 |
| `05-family-invite.yaml` | 가족 초대 코드 발급 | pet 1마리 이상 | 초대 1건 추가 | 1일 5회 |
| `06-offline-resync-android.yaml` | 오프라인 3건 완료 → 연결 복구 → 재동기화 | 루틴 미완료 | 루틴 미완료 (복원) | 무제한 |
| `07-follow.yaml` | 공개 프로필 팔로우 → 팔로잉 피드 반영 | 미팔로우 | 미팔로우 (복원) | 무제한 |
| `08-challenge.yaml` | 챌린지 참가(홈 탭 펫·챌린지 세그먼트) → 인증 게시 | 미참가 | 참가 1건 | 초기화 필요 |
| `09-shorts.yaml` | 숏폼 좋아요·댓글·업로드 진입·신고 시트 | 시드 숏폼 | 댓글 1건 추가 | 무제한 |
| `10-care-discover.yaml` | 발견 탭(전체 화면 지도) → 핀 탭→프로필 3탭·돌봄 기록·급식 중복 안내 | 길동물 시드 | 물 기록 1건 추가 | 초기화 권장 |
| `11-care-register.yaml` | 새 길동물 등록 → 사전 중복 비교 → "같아요" 합류 → 일상 게시 | 길동물 시드 | 목격 1건 + 게시물 1건 (새 프로필 없음) | 초기화 권장 |
| `12-care-register-new.yaml` | 등록 완주 — "전부 다른 아이" → 지자체 신고 안내 → 프로필 생성 | 길동물 시드 | 길동물 1마리 추가 | **초기화 필요** |
| `13-care-wiki.yaml` | 정보 Wiki — 남의 제안 승인 → 반영 / 내 제안엔 승인 버튼 없음 | 대기 제안 1건(시드) | 제안 1건 반영 + 1건 대기 | **초기화 필요** |
| `14-care-alias.yaml` | 길동물 개인 별명 — 즉시 반영·공용 이름 불변·프로필 "내가 돌보는 아이들" | 흐름 10의 contributor | 별명 1건 | 멱등(자체 정리) |
| `15-profile-edit.yaml` | 프로필 편집 — `profile-edit` → `edit-profile-*` → `updateProfile` 왕복 | pet 1마리 | bio 변경 (멱등 정리) | 무제한 |

흐름 2~15는 흐름 1이 만든 세션을 이어 쓴다. 전체를 순서대로 돌리는 것을 기준으로 작성했다.

흐름 10~14는 iOS 전용이다. 위치가 필요한데 `xcrun simctl location`에 해당하는
Android 명령이 에뮬레이터 콘솔(telnet)뿐이라 스크립트에서 다루기 어렵다.
`scripts/e2e.sh`가 iOS에서만 위치 권한 부여와 좌표 설정을 한다.

**흐름 06은 Android 전용이다.** Maestro의 `setAirplaneMode`가 Android에서만 동작한다.
FR-07(오프라인 루틴 기록)은 pgTAP·vitest·iOS Maestro 어느 쪽도 덮지 못하는 유일한 구간이라
이 흐름 하나를 위해 Android 경로를 따로 둔다. 실행 절차는 아래 "Android" 절을 볼 것.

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
| `MAESTRO_APP_ID` | 대상 앱 번들 ID | 없음 (필수) | `app.pawcket.mobile` |
| `E2E_EMAIL` | 테스트 계정 이메일 | `e2e@pawcket.test` | — |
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

npm run e2e:ios        # 흐름 01~05 (시뮬레이터)
npm run e2e:android    # 흐름 01·06 (에뮬레이터 — Android 절 참조)
```

`scripts/e2e.sh`가 데이터·세션 초기화, OTP 서버 기동, 흐름 순차 실행까지 한다.
**CI도 같은 스크립트를 부른다** — 로컬에서 되는 것과 CI에서 도는 것이 갈라지지 않게 하려는 것이다.

흐름을 디렉터리째 넘기지 않는 이유는 순서가 보장되지 않아서다. 흐름 02~06은
흐름 01이 만든 세션을 이어 쓴다.

개별 흐름만 돌릴 때:

```bash
maestro test --platform ios .maestro/flows/02-routine-complete-undo.yaml \
  -e MAESTRO_APP_ID=app.pawcket.mobile
```

기기가 둘 이상 붙어 있으면 `--platform`이 필요하다. iOS 시뮬레이터와 Android
에뮬레이터가 함께 떠 있으면 Maestro가 아무 쪽이나 고른다.

작성 중 선택자를 확인할 때는 화면 계층을 직접 들여다본다.

```bash
maestro --platform ios hierarchy
```

### 부분 실행

```bash
E2E_FLOWS="01-onboarding-signup 02-routine-complete-undo 09-shorts" ./scripts/e2e.sh ios
```

흐름 이름(확장자 없이)을 공백으로 나열하면 그 흐름만 순서대로 돈다. 초기화·OTP 서버는 그대로 한다.
흐름 02~14는 01의 세션을 이어 쓰므로 01을 빼면 안 된다.

### 앱이 떠 있으면 세션 초기화가 무효다 (2026-08-22)

`reset-app-session.sh`는 세션 DB 파일을 지우는데, 앱 프로세스가 살아 있으면 그 프로세스가 쥔
DB가 되살아난다 — 사용자 확인용으로 시뮬레이터에 앱을 띄워 둔 채 스위트를 돌렸더니 흐름 01의
OTP 로그인이 "인증 실패"로 어긋나고 02~08이 연쇄 실패했다. 지금은 스크립트가 먼저
`simctl terminate`를 한다. 스위트 전에 앱을 수동으로 내릴 필요는 없지만, 스위트 **중**에 앱을
조작하면 안 된다(Metro 리로드도 마찬가지 — 소스 저장이 흐름을 끊는다).

### Modal을 닫은 직후 다른 Modal을 열면 접근성 트리가 빈다 (2026-08-22)

화면엔 그려지는데 `maestro hierarchy`는 상태바만 돌려준다 — UIKit이 닫히는 VC와 다음 present를
얽는 문제로, 대기로는 안 풀린다. 앱 쪽에서 피한다: 작은 팝오버(전역 펫 스위처)는 Modal이 아니라
루트 절대 배치 오버레이, 순서형 시트(프로필 관리)는 닫은 뒤 250ms 후 다음 Modal을 연다.
증상이 보이면 먼저 `maestro hierarchy`로 트리가 비었는지 확인할 것.

## CI

`.github/workflows/e2e.yml`이 Android 에뮬레이터에서 `npm run e2e:android`를 돌린다.

- **언제**: 수동 실행(`workflow_dispatch`), 매일 03:00 KST, 그리고 `e2e` 라벨이 붙은 PR
- **왜 ci.yml과 분리했나**: 앱 빌드 + 에뮬레이터 부팅까지 20~40분이라 매 PR에 물리면
  피드백이 너무 느려진다
- **왜 Android인가**: Supabase 로컬 스택이 Docker를 요구하는데 GitHub의 macOS 러너에는
  Docker가 없다. 흐름 06의 `setAirplaneMode`도 Android 전용이다

> **이 워크플로는 아직 한 번도 돌지 않았다.** 저장소에 git 원격이 없어 Actions를 띄울 수
> 없었다. 로컬에서 확인한 것은 워크플로가 부르는 명령(`npm run e2e:android`)과
> 그것이 의존하는 것들(Metro의 `/status`, `supabase status --output json`의
> `ANON_KEY`·`DB_URL` 키, YAML 파싱)이다. 러너 환경 자체는 미검증이다.

## Android (흐름 06 전용)

흐름 06은 기내 모드를 토글해 오프라인 큐를 검증한다. iOS 경로와 준비물이 다르다.

### 1. Supabase URL이 `10.0.2.2`여야 한다

에뮬레이터에서 `127.0.0.1`은 **기기 자신의 루프백**이다. `adb reverse tcp:54321`로
호스트를 뚫으면 앱은 붙지만, 그 경로는 기기 loopback이라 **기내 모드의 영향을 받지 않는다** —
"오프라인"이 재현되지 않아 흐름이 통과해도 아무것도 증명하지 못한다.

`10.0.2.2`가 에뮬레이터에서 호스트 루프백을 가리키는 표준 별칭이고, 이 경로는
에뮬레이트된 네트워크를 거치므로 기내 모드에 정상적으로 끊긴다. 로컬 Supabase는
`0.0.0.0:54321`에 바인딩돼 있어 그대로 도달한다.

**셸 환경변수로는 덮이지 않는다.** Expo는 `process.env` 주입과 `.env` **파일 내용**을
둘 다 번들에 넣고, `lib/supabase.ts`가 읽는 가상 env 모듈에는 파일 쪽이 반영된다
(번들을 직접 받아 확인했다). `.env.local`을 쓴다 — `.env`보다 우선한다.

```bash
cat > apps/mobile/.env.local <<'EOF'
EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321
EOF

cd apps/mobile && npx expo start --dev-client --port 8082 --clear
```

`.env.local`은 `.gitignore` 대상이고, **iOS로 돌아갈 때는 지운다**.
포트를 8082로 두는 이유는 iOS Metro(8081)와 공존시키기 위해서다.

> 앱에 플랫폼 분기를 넣지 않았다. 빌드 시점 환경 설정 차이일 뿐 운영 코드는 동일하다.

확인 방법 — 번들에 어떤 URL이 들어갔는지 직접 본다.

```bash
curl -s "http://localhost:8082/apps/mobile/index.bundle?platform=android&dev=true" \
  | grep -c '10\.0\.2\.2:54321'
```

### 2. 에뮬레이터·빌드

```bash
export ANDROID_HOME=$HOME/Library/Android/sdk
export JAVA_HOME=/opt/homebrew/opt/openjdk@21
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

$ANDROID_HOME/emulator/emulator -avd <AVD 이름> &
adb wait-for-device
adb reverse tcp:8081 tcp:8082          # dev-client → Android Metro

cd apps/mobile && npx expo run:android --no-bundler
```

관리형 워크플로라 첫 실행에서 `expo prebuild`가 `apps/mobile/android/`를 만든다.
이 디렉터리는 `.gitignore` 대상이다.

### 3. 실행

```bash
# 흐름 01로 계정을 만든 뒤 06을 돌린다 (Android 기기에는 세션이 없다)
docker exec -i supabase_db_pawcket psql -U postgres -d postgres \
  -v email=e2e@pawcket.test < .maestro/reset-test-data.sql
python3 .maestro/otp-server.py &

maestro test .maestro/flows/01-onboarding-signup.yaml -e MAESTRO_APP_ID=app.pawcket.mobile
maestro test .maestro/flows/06-offline-resync-android.yaml -e MAESTRO_APP_ID=app.pawcket.mobile
```

기기가 둘 이상 붙어 있으면 `--device <id>`로 지정한다.

### 4. Android에서 다르게 동작하는 것

| 항목 | iOS | Android |
|---|---|---|
| `checked` / `enabled` 매처 | RN 상태 미반영 (아래 절 참조) | 정상 반영 |
| `routine-card-*` 완료 판정 | `text: 'checkbox, checked'` | `checked: true` |
| 동의 스위치 | `text: '1'` / `'0'` | `checked: true` / `false` |
| `setAirplaneMode` | **미지원** | 지원 |
| 알림 권한 | 앱 Alert만 | 앱 Alert → (켜기 선택 시) OS 권한 다이얼로그. 흐름은 '나중에'를 골라 OS 단계에 가지 않는다 |

**흐름은 이 차이를 subflow로 흡수한다.** `subflows/assert-switch.yaml`과
`subflows/assert-routine-done.yaml`이 `${E2E_PLATFORM}`으로 분기하고,
`scripts/e2e.sh`가 그 값을 넘긴다. 그래서 같은 흐름 파일이 양쪽에서 돈다.

리터럴 값을 분기마다 고정하는 이유: `checked: ${STATE == 'on'}` 같은 식은 치환 결과가
문자열이라 boolean으로 강제되는지 보장할 수 없다. 분기를 늘리고 값을 고정했다.

화면 크기 차이도 하나 있었다 — 프로필의 계정 삭제 버튼이 Android에서는 화면 밖이라
흐름 04에 `scrollUntilVisible`을 넣었다. 이미 보이면 즉시 끝나므로 iOS에도 안전하다.

### 5. Android에서 겪은 것

| 증상 | 원인 | 조치 |
|---|---|---|
| 흐름 도중 런처가 뜨고 요소를 못 찾음 | **Android의 `hideKeyboard`는 BACK 키**다. 키보드가 이미 내려가 있으면 앱을 빠져나간다 | 흐름 01에서 `hideKeyboard` 제거, 제목 탭으로 대체 |
| 조건부 `runFlow`가 전부 SKIP되고 계층이 비어 보임 | Maestro Android 드라이버 인스트루멘테이션이 죽어 있음 | `adb uninstall dev.mobile.maestro{,.test}` 후 재실행하면 재설치된다 |
| dev-client 안내 시트가 안 닫힘 | iOS는 본문이 계층에 올라오지만 Android는 헤더만 올라온다 | 조건을 `Runtime version.*`으로 (양쪽 공통) |
| `maestro`가 iOS 시뮬레이터를 골라감 | 두 기기가 동시에 붙어 있음 | `--platform android` |
| 에뮬레이터가 앱 실행 시점에 죽음 | 호스트 메모리 부족 (16GB에 colima 6GB + 에뮬레이터 + Metro) | iOS 시뮬레이터·Metro를 내리고 실행 |

### 숏폼 편집 화면(트림·커버·음소거)은 E2E 단언 없이 실측한다

2026-09-02부터 "영상 올리기" 뒤에 편집 화면(`short-editor`)이 끼지만, 흐름 09는 여전히
시스템 선택기를 여는 데서 취소한다 — 시뮬레이터 라이브러리에 영상이 없으면 편집 화면이
열리지 않기 때문이다. 편집 화면 자체는 다음 절차로 실측한다(README §검증):

```bash
# 60초가 넘는 샘플 영상을 시뮬레이터 화면 녹화로 만들어 사진 앱에 넣는다 (ffmpeg 불필요)
xcrun simctl io booted recordVideo --codec h264 --force /tmp/sample-70s.mp4 &   # 72초 뒤 Ctrl-C
xcrun simctl addmedia booted /tmp/sample-70s.mp4
```

`react-native-video-trim`은 네이티브 의존(FFmpeg-kit 번들)이라 추가 후 **dev-client를 다시
빌드**해야 한다(`npx expo run:ios --no-bundler` — Metro는 따로 띄운 채). `pod install`이
`Unicode Normalization not appropriate for ASCII-8BIT`로 죽으면 셸 로케일 문제다 —
`LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8`을 앞에 붙인다(실행으로 확인).

### Android 빌드 준비물 (2026-09-08 — 영상 편집 검증하며 발견)

- **카카오 SDK Maven 저장소**: `@react-native-seoul/kakao-login`은 `devrepo.kakao.com` 저장소가 있어야
  Gradle 의존성이 풀린다. `app.json`의 `expo-build-properties` 플러그인에 `extraMavenRepos`로 넣어 뒀다
  (없으면 `Could not find com.kakao.sdk:v2-common`으로 죽는다).
- **Google Maps 키**: `app.config.ts`가 `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY`가 있을 때만
  `android.config.googleMaps`를 만든다(2026-09-10). 예전처럼 app.json에 `${...}` 리터럴을 두면
  app.json은 env를 치환하지 않아 매니페스트 병합이 `requires a placeholder substitution`으로 죽는다.
  키가 없으면 meta-data 자체가 안 생겨 빌드는 통과하고 지도 타일만 비어 보인다. EAS Android 빌드는
  eas.json env 또는 EAS 시크릿으로 이 변수를 넣어야 지도가 뜬다.
- **Maps 키 발급·등록 절차** (아직 발급 전, 2026-09-12 기준):
  1. Google Cloud Console → 프로젝트 선택 → *API 및 서비스 → 라이브러리* → **Maps SDK for Android** 사용 설정.
  2. *사용자 인증 정보 → 사용자 인증 정보 만들기 → API 키* → 이름 `pawcket-android-maps`.
  3. 키 제한: *애플리케이션 제한사항 = Android 앱* → 패키지 `app.pawcket.mobile` + SHA-1을 **셋** 등록
     (로컬 디버그 `~/.android/debug.keystore`: `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`,
     EAS 키스토어: `npx eas-cli credentials -p android` → 프로필 → Keystore → SHA-1,
     Play 앱 서명 키: Play Console → 앱 무결성). *API 제한사항 = Maps SDK for Android*만.
  4. 등록: `apps/mobile/eas.json`의 `preview`·`production` `env`에 `"EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY": "AIza…"`
     (다른 공개 키와 같은 관례 — Android 키는 SHA-1 제한이 걸려 있어 바이너리 노출이 전제다),
     로컬 Android 검증은 `apps/mobile/.env.local`에 같은 변수. app.config.ts가 env를 읽어 매니페스트에 넣는다.
  5. 확인: `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY=… npx expo config --json | jq .android.config` 에 키가 보이고,
     EAS Android 빌드 후 발견 탭 지도 타일이 뜨면 끝.
- 에뮬레이터 GPU: `-gpu host`(Metal 변환기)는 이 호스트에서 qemu가 크래시했고, `-gpu swiftshader_indirect`는
  동작하지만 CPU를 260%+ 먹어 호스트가 바쁘면 System UI/런처가 ANR을 낸다. 편집 화면의 프레임 추출
  (MediaMetadataRetriever)도 에뮬레이터에서는 12장에 수 분이 걸린다 — 실기기 기준으로 판단할 것.
- 새 설치 + 기존 계정으로 로그인하면 활성 펫이 비어 홈이 "안녕하세요!"로 뜨고 "영상 올리기"가
  "반려동물을 먼저 등록해 주세요"를 낸다(펫 스위처에서 한 번 선택하면 해결). 첫 펫 자동 선택이
  없는 것으로 보여 후속 확인 대상.

### 로컬 storage 컨테이너가 unhealthy할 때

`config.toml`의 `[storage] enabled`는 **건드리지 않는다.** 마이그레이션 `0003`이
`storage.buckets`에 media 버킷을 만들기 때문에 끄면 CI의 `supabase start`가
`relation "storage.buckets" does not exist`로 죽는다 — 실제로 그렇게 새어 나갔다.

로컬만 해당 컨테이너를 빼고 띄운다.

```bash
supabase start -x storage-api,imgproxy
```

(unhealthy의 원인은 colima가 x86_64로 떠 있어 Apple Silicon에서 에뮬레이션되던 것 —
*2026-08-30 colima를 aarch64 + vz로 재생성해 해결됐다*: `supabase start` 전체 기동에서
storage-api까지 healthy. 이제 `-x storage-api,imgproxy` 제외 없이 띄워도 되고,
media-ingest·EXIF 통합 테스트도 로컬에서 돌릴 수 있다. 위 절차는 x86 환경을 다시
만나는 경우를 위해 남겨 둔다.)

## 계측 발화 확인 (analytics-capture.py)

태소노미에 이벤트를 등록한 것과 그 이벤트가 실제로 나가는 것은 다른 이야기다.
운영 PostHog 없이 후자를 확인하려고 로컬 수집기를 둔다 — 앱이 보내는 요청을 그대로
받아 이벤트 이름과 속성을 찍는다.

```bash
python3 .maestro/analytics-capture.py &     # 127.0.0.1:9010, /tmp/pawcket-analytics.jsonl
```

`apps/mobile/.env.local`에 두 줄을 넣고 **Metro를 재시작**한다
(`EXPO_PUBLIC_*`는 번들 시점에 인라인되므로 재시작 없이는 반영되지 않는다):

```
EXPO_PUBLIC_POSTHOG_KEY=phc_local_capture
EXPO_PUBLIC_POSTHOG_HOST=http://localhost:9010
```

Metro는 반드시 `apps/mobile`에서 띄운다. 저장소 루트에서 띄우면
`expo/AppEntry`가 `../../App`을 찾지 못해 앱이 빨간 화면으로 뜬다(실행으로 확인).

흐름을 돌린 뒤 배치 flush를 15초쯤 기다렸다가 수집 파일을 본다. 확인이 끝나면
`.env.local`을 되돌리고 수집기를 내린다.

## 테스트 데이터 초기화

### DB

흐름 1은 계정이 없는 상태에서만 성립한다. 회귀를 돌리기 전에 실행한다.

```bash
psql "$DATABASE_URL" -v email=e2e@pawcket.test -f .maestro/reset-test-data.sql
```

로컬 스택을 쓴다면:

```bash
docker exec -i supabase_db_pawcket psql -U postgres -d postgres \
  -v email=e2e@pawcket.test < .maestro/reset-test-data.sql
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
./.maestro/reset-app-session.sh app.pawcket.mobile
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

### Android — 흐름 01·06 완주

에뮬레이터(Medium_Phone_API_35, Android 15, arm64)에서:

- **흐름 01 완주.** `.env.local`로 Supabase URL을 `10.0.2.2`로 바꾼 뒤 통과했다.
- **흐름 06 2회 연속 완주** (38스텝, `exit=0`). 기내 모드 3건 완료 → 오프라인 배지 3건 →
  연결 복구 → flush → 배지 소멸 → **콜드 스타트 후에도 `3 / 5`** → 3건 취소 →
  `routine_logs=0`으로 시작 상태 복원. 콜드 스타트 시점에는 낙관적 상태도 큐도 없으므로
  그 값의 출처는 서버뿐이고, 멱등키가 동작했다면 6건이 아니라 3건이어야 한다.

**흐름 06이 찾아낸 앱 결함 2건 (모두 수정함)**

| 결함 | 증상 | 원인 | 조치 |
|---|---|---|---|
| 오프라인 완료가 즉시 저장되지 않음 | 기내 모드에서 완료해도 **약 3분간** 큐에도 서버에도 없다. 그 사이 앱을 종료하면 사라진다 | `complete()`는 RPC 응답을 기다렸다가 실패했을 때만 큐에 넣는데 RN `fetch`에 기본 타임아웃이 없다 | `RPC_TIMEOUT_MS`(8초) + `withTimeout()`. 늦게 원래 요청이 성공해도 같은 멱등키라 서버가 중복을 흡수한다. 회귀 테스트 4건 |
| 재동기화 결과가 화면에 안 뜸 | 서버엔 3건인데 오늘 탭은 `1 / 5` | `App.tsx`가 `flush()` 뒤 쿼리를 무효화하지 않고 `staleTime`이 30초 | 전송 성공 시 `['routine-logs']` 무효화 |

### 아직 확인하지 못한 것

- **실물 기기.** 위 결과는 전부 시뮬레이터·에뮬레이터다.
- **Android에서 흐름 02~05.** iOS 속성 제약(`checked`/`enabled`) 때문에 매처를 바꿔야 한다.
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
- **부분 실행(E2E_FLOWS)은 반드시 `01-onboarding-signup`을 맨 앞에** — reset-app-session이 세션 DB를 지우므로, 로그인 흐름 없이 시작한 02~14는 전부 로그인 화면에서 `tab-*` 단언에 실패한다(4흐름 동시 적색 = 이 실수).
- **Maestro `eraseText`는 커서 왼쪽만 지운다** — `tapOn` 위치에 따라 커서가 글자 앞에 놓이면 아무것도 안 지워지고 새 글자가 앞에 끼어든다(`fresh2@pawcket.test.test.testtest`). 입력 칸의 지우기 버튼(`이메일 지우기`)을 누르거나 `eraseText` 전에 칸 끝을 탭할 것.
- **커스텀 체크박스의 `checked:` 단언** — RN `accessibilityRole="checkbox"`는 iOS 값이 "checkbox, checked" 문자열이라 Maestro `checked`가 항상 false다. `accessibilityRole="switch"`로 두면 값이 "1"/"0"이 되어 단언이 통한다(온보딩 동의 체크박스).
- **13·14는 10·11 뒤에만 green이다** — 위키 제안·별명 저장은 RLS가 contributor(돌봄·목격 기록자)에게만 허용한다. 10(돌봄 기록)·11(목격)이 e2e 사용자를 contributor로 만들어 주므로 부분 실행은 `01 10 11 13 14` 순서로. 빠뜨리면 DB 로그에 `new row violates row-level security policy for table "animal_aliases"`가 남는다.
- **GoTrue `/otp`·`/user`가 간헐적으로 10초 타임아웃(504)** — *2026-08-30 근본 원인 확정·해결*: colima가 x86_64(qemu TCG 에뮬레이션)로 떠 있어 DB 왕복이 상시 10~20배 느렸고, 호스트 부하가 겹치면(특히 전체 스위트 실행이 트리거) GoTrue의 10초 데드라인을 넘겼다. **colima를 aarch64 + vz(네이티브)로 재생성**해 해결 — `/otp`가 10~30초 → 0.03초. 재현 절차: `colima delete && colima start --arch aarch64 --vm-type vz --cpu 4 --memory 4 --mount-type virtiofs && supabase start`(마이그레이션·시드 자동 재적용, 도커 볼륨은 초기화됨). 흐름 01의 '로그인 실패' 알림 재시도 가드는 일반 안전망으로 유지한다.
- **16-notification-inbox** — 종(알림함) 진입 + 빈 상태. 단일 계정 하네스라 인박스는 결정적으로 비어 있다(자기반응 억제·타 계정 수신) — 채워진 목록·읽음·dedupe는 pgTAP 24, 표기는 vitest가 커버. 참고: 종은 0035부터 알림함이다(동의 관리는 기어 → 알림 설정·보호자 설정 경로 유지, 흐름 03 무영향).
