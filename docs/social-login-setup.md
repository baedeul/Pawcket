# 소셜 로그인 콘솔 설정 (Kakao · Google)

코드는 전부 올라가 있다. 이 문서의 값만 채우면 동작한다.

관련 코드: [`auth-service.ts`](../apps/mobile/src/features/auth/services/auth-service.ts) ·
[`app.config.ts`](../apps/mobile/app.config.ts) · [`preflight-release.mjs`](../scripts/preflight-release.mjs)

## 동작 구조

Apple과 같은 경로다 — 네이티브 SDK로 **OIDC idToken**을 받아 `signInWithIdToken`으로 넘긴다.
브라우저 리다이렉트가 없으므로 카카오는 카카오톡 앱으로 바로 전환된다.

env가 곧 기능 스위치다. 키가 없으면 `app.config.ts`가 네이티브 플러그인을 빼고,
`auth-service`의 가용성 판정이 `false`가 되어 버튼도 함께 숨는다. **빌드와 UI가 같은 조건으로
움직이므로 "버튼은 있는데 누르면 죽는" 상태가 생기지 않는다.**

| 변수 | 값 | 쓰이는 곳 |
|---|---|---|
| `EXPO_PUBLIC_KAKAO_APP_KEY` | Kakao **네이티브 앱 키** | 플러그인(URL 스킴) · 런타임 |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Google **iOS** 클라이언트 ID | URL 스킴 파생 · iOS configure |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Google **웹** 클라이언트 ID | Android idToken의 aud · configure |

---

## ⚠️ 놓치기 쉬운 세 가지

**1. 카카오는 Supabase에 키를 두 개 넣어야 한다 — REST API 키만으로는 실패한다.**
Supabase Kakao provider에는 역할이 다른 두 자리가 있다.

| 자리 | 값 | 쓰임 |
|---|---|---|
| Client ID / Secret | **REST API 키** + Client Secret | OAuth 웹 플로우용 |
| **Client IDs**(허용 aud 목록) | **네이티브 앱 키** | `signInWithIdToken` 검증용 ← **우리가 쓰는 방식** |

우리는 네이티브 SDK로 idToken을 받으므로 그 토큰의 `aud`는 **네이티브 앱 키**다.
이 값을 허용 목록에 넣지 않으면 로그인 시트까지는 뜨고 마지막에 거부된다:

```
로그인 실패: Unacceptable audience in id_token: [<네이티브 앱 키>]
```

> 실제로 이 오류를 겪었다(2026-08-12, preview). REST API 키만 넣어 둔 상태였다.
> **REST API 키를 네이티브 키로 교체하는 게 아니라, 네이티브 앱 키를 허용 목록에 추가**한다.
> 필드가 하나뿐이면 콤마로 병기한다. Google에서 iOS·웹 ID를 둘 다 넣는 것과 같은 구조다.

**2. Google은 Supabase에 클라이언트 ID를 두 개 등록해야 한다.**
idToken의 `aud`가 iOS는 iOS 클라이언트 ID, Android는 웹 클라이언트 ID다.
Supabase Google provider의 **Authorized Client IDs**에 **둘 다** 넣지 않으면
한 플랫폼만 되고 다른 쪽은 실패한다.

**3. Android 카카오 키 해시는 하나가 아니라 최대 세 개다.**
카카오는 APK를 **실제로 서명한 인증서**의 해시로 앱을 식별한다. 그런데 Android에서는
빌드 경로마다 서명 키가 다르다:

| 서명 키 | 언제 서명하나 | 해시 출처 |
|---|---|---|
| **debug** | `expo run:android`, 에뮬레이터 E2E | 로컬 `~/.android/debug.keystore` (개발 머신마다 다름) |
| **EAS 업로드 키** | `eas build -p android` 산출물 | `eas credentials`의 SHA-1 |
| **Google 앱 서명 키** | Play Store가 재서명해 **사용자에게 배포**하는 빌드 | Play Console → 앱 무결성 → 앱 서명 키 인증서 |

세 번째가 함정이다. Google Play **App Signing**(신규 앱 기본값)을 쓰면 스토어가 업로드
AAB를 자기 키로 **다시 서명**해 배포한다. 그래서 개발·내부배포에서 되던 카카오 로그인이
**정식 출시판에서만** 실패한다 — 등록한 건 debug·업로드 키뿐이고 실제 배포 서명은
Google 키이기 때문이다. Play에 올리기 전에 세 번째까지 등록해 둔다.

---

## 선행 · 현재 상태 (2026-08-12 검증)

콘솔 값을 넣기 전에 두 가지가 먼저다.

### 1) EAS 프로젝트 슬러그 정합 — 안 맞으면 키를 넣을 수조차 없다
EAS 서버 프로젝트(`@baedeul/lobit`, projectId `029f7f77`)의 슬러그는 `lobit`이다.
app.json `slug`가 `pawcket`이면 `eas env:*`·`eas build`·`eas credentials`가 전부
`Slug ... does not match`로 **하드 실패**해(실측 재현) 키 주입·빌드가 통째로 막힌다.
그래서 app.json `slug`는 **`lobit`으로 둔다** — 제품 노출값(name=Pawcket,
bundle=app.pawcket.mobile, scheme=pawcket)과 무관한 내부 식별자다.
> EAS 프로젝트를 expo.dev에서 pawcket으로 개명한다면, **그때 app.json slug도 pawcket으로
> 함께** 바꿔야 한다. 둘은 항상 같아야 한다.

### 2) 번들 리네임(app.lobit.mobile → app.pawcket.mobile)이 Apple을 깨뜨린다
Apple 로그인·계정삭제 코드는 "번들 ID = client_id = aud"를 전제한다. 번들이 바뀌었으므로
**원격 세 곳**을 새 번들로 맞추지 않으면 재로그인이 거부되거나 삭제 시 revoke가 실패한다.

| 바꿀 값 | 위치 | 안 바꾸면 |
|---|---|---|
| Apple provider **Authorized Client IDs** | Supabase 대시보드 (preview+production) | 로그인이 aud 불일치로 **거부** |
| EF 시크릿 **`APPLE_CLIENT_ID`** | `supabase secrets set` (두 프로젝트) | 로그인은 되나 refresh token 저장·삭제 revoke가 **조용히 실패** (Apple 5.1.1(v)) |
| **App ID** `app.pawcket.mobile` + Sign in with Apple | Apple Developer | Apple이 그 aud로 토큰 서명 불가 |

팀(`APPLE_TEAM_ID`)을 그대로 두면 Apple `sub`가 팀 스코프라 기존 사용자는 재연결된다.
> 실패가 조용하다: `auth-service.ts:112-124`(교환)·`account-delete/index.ts:42-48`(revoke)이
> 에러를 삼켜 화면상 정상처럼 보인다. 실기기에서 로그인 후 `apple_oauth_tokens` 행 생성과
> 삭제 시 `/auth/revoke` 200을 직접 확인할 것.

### 검증 스냅샷 (Supabase identities)

| 프로젝트 | identity | 의미 |
|---|---|---|
| preview (`yuowtahjkfzqhcgqluoi`) | `apple` ×1 | Apple 실기기 로그인 성공 — **단, 옛 번들 기준** |
| production (`obvptavokimkssaxdmdf`) | `email` ×1 | 소셜 0 |
| 둘 다 | `kakao`·`google` 0 | 소셜 신규 2종 미검증 |

**키 현황**: `EXPO_PUBLIC_KAKAO_APP_KEY`는 루트 `.env`에 실물 값이 있고 **preview EAS env 주입 완료**.
production EAS env · Google 두 키 · Kakao/Google 콘솔 설정은 미완.

---

## Kakao

1. [Kakao Developers](https://developers.kakao.com) → 내 애플리케이션 → 애플리케이션 추가
2. **앱 키** → `네이티브 앱 키` 복사 → `EXPO_PUBLIC_KAKAO_APP_KEY`
3. **플랫폼** 등록
   - iOS 번들 ID: `app.pawcket.mobile`
   - Android 패키지명: `app.pawcket.mobile`
   - Android **키 해시** 등록 — 위 ⚠️3의 세 키를 모두 등록한다. 카카오 키 해시는
     SHA-1 인증서의 **raw 바이너리를 base64**한 값이다(hex 지문이 아니다).

     **① debug** — 로컬 키스토어에서 직접 뽑는다:
     ```bash
     keytool -exportcert -alias androiddebugkey -keystore ~/.android/debug.keystore \
       -storepass android | openssl sha1 -binary | openssl base64
     ```
     > 이 개발 머신 기준값: `LlZUxAS/pKGMwExWjj4k80pqFjo=`
     > (debug 키스토어는 머신마다 다르므로 팀원은 각자 위 명령으로 뽑아 추가 등록해야 한다)

     **② EAS 업로드 키 · ③ Google 앱 서명 키** — SHA-1 지문을 위 출처(⚠️3 표)에서
     확인한 뒤 hex → base64로 변환한다:
     ```bash
     echo "<SHA1-HEX>" | tr -d ':' | xxd -r -p | openssl base64
     ```
     > ③은 Play Console에 앱을 올린 뒤에야 값이 생긴다. ①②만 먼저 등록하고
     > 출시 직전에 ③을 추가해도 된다(정식 배포판에서만 필요하므로).
4. **카카오 로그인** → 활성화 `ON`
5. **카카오 로그인 → 고급 → OpenID Connect** 활성화 `ON`
   — **이걸 켜야 idToken이 내려온다.** 끄면 SDK는 성공을 반환하면서 idToken만 비우고,
   앱은 `OIDC_DISABLED` 문구를 띄운다
6. **동의항목** → 닉네임 필수, 이메일 선택 (이메일은 비즈 앱 검수가 필요할 수 있다)
7. **보안** → Client Secret 발급 → `ON`
8. Supabase 대시보드 → Authentication → Providers → **Kakao** 활성화
   - Client ID: **REST API 키** / Client Secret: 7번에서 발급한 값
   - **Client IDs(허용 aud 목록)에 네이티브 앱 키를 추가** — 이게 빠지면
     `Unacceptable audience in id_token`으로 로그인이 실패한다 (위 ⚠️1)
9. Kakao 콘솔 → 카카오 로그인 → **Redirect URI**에 추가:
   `https://<project-ref>.supabase.co/auth/v1/callback`

## Google

1. [Google Cloud Console](https://console.cloud.google.com) → 프로젝트 생성 → OAuth 동의 화면 구성
2. API 및 서비스 → 사용자 인증 정보 → **OAuth 클라이언트 ID** 3개 생성
   | 유형 | 입력값 | 결과 |
   |---|---|---|
   | iOS | 번들 ID `app.pawcket.mobile` | → `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` |
   | 웹 애플리케이션 | 리디렉션 URI에 Supabase callback | → `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` + 시크릿 |
   | Android | 패키지명 `app.pawcket.mobile` + SHA-1 지문 | 등록만 (코드에서 안 쓴다) |

   `google-services.json`은 **필요 없다.** 플러그인에 `iosUrlScheme`을 주면 Firebase
   비의존 모드로 동작한다 (`withGoogleSignIn.js`의 `withGoogleSignInWithoutFirebase`).
   분석 문서 v0.4가 전제한 `google-services.json`은 이 경로에서는 불필요하다.

3. Supabase 대시보드 → Authentication → Providers → **Google** 활성화
   - Client ID / Secret: **웹** 클라이언트의 값
   - **Authorized Client IDs**: `iOS 클라이언트 ID`, `웹 클라이언트 ID` **둘 다** (위 ⚠️2)

## 키를 받은 뒤

키는 **EAS env(빌드용)**와 각 **provider 콘솔** 양쪽에 넣는다. preview·production 두 Supabase
프로젝트가 서로 다른 provider 설정 대상이다(Apple도 두 곳 다 활성화돼 있다).

**이미 넣은 것**: `EXPO_PUBLIC_KAKAO_APP_KEY` → **preview** EAS env.
**남은 것**(EAS env):

```bash
# Kakao — production 에도
eas env:create production --name EXPO_PUBLIC_KAKAO_APP_KEY   --value <네이티브앱키>     --visibility plaintext
# Google — preview·production 각각 (iOS·웹 두 키)
eas env:create preview    --name EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID --value <iOS클라이언트ID> --visibility plaintext
eas env:create preview    --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value <웹클라이언트ID>  --visibility plaintext
eas env:create production --name EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID --value <iOS클라이언트ID> --visibility plaintext
eas env:create production --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value <웹클라이언트ID>  --visibility plaintext
```

> 이 명령들은 위 **선행 1)** 이 해소돼 있어야 동작한다(slug 불일치면 전부 실패).
> `eas env:create`는 `eas env:set`으로 대체 예정이나 아직 동작한다.

**로컬 dev-client로 먼저 테스트**하려면 EAS env가 아니라 `apps/mobile/.env.local`에 키를 넣고
같은 파일의 `EXPO_PUBLIC_SUPABASE_URL`을 preview(`https://yuowtahjkfzqhcgqluoi.supabase.co`)로
덮어써야 한다 — 기본 `apps/mobile/.env`는 로컬 스택(127.0.0.1)을 가리켜 provider가 없다.

그다음:

```bash
npm run preflight:release
```

세 변수(kakao·google iOS·google web)가 빠져 있으면 여기서 실패한다. 통과하면 dev-client를
다시 빌드해야 한다 — 네이티브 모듈이 추가됐으므로 기존 빌드에는 들어 있지 않다.

```bash
npx expo run:ios --device
```
