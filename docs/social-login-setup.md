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

## ⚠️ 놓치기 쉬운 두 가지

**1. 카카오는 앱에 넣는 키와 Supabase에 넣는 키가 다르다.**
앱에는 **네이티브 앱 키**, Supabase provider의 Client ID에는 **REST API 키**를 넣는다.
같은 카카오 앱에서 나오는 서로 다른 값이다. 바꿔 넣으면 로그인 시트까지는 뜨고
Supabase가 `aud` 불일치로 거부한다.

**2. Google은 Supabase에 클라이언트 ID를 두 개 등록해야 한다.**
idToken의 `aud`가 iOS는 iOS 클라이언트 ID, Android는 웹 클라이언트 ID다.
Supabase Google provider의 **Authorized Client IDs**에 **둘 다** 넣지 않으면
한 플랫폼만 되고 다른 쪽은 실패한다.

---

## Kakao

1. [Kakao Developers](https://developers.kakao.com) → 내 애플리케이션 → 애플리케이션 추가
2. **앱 키** → `네이티브 앱 키` 복사 → `EXPO_PUBLIC_KAKAO_APP_KEY`
3. **플랫폼** 등록
   - iOS 번들 ID: `app.pawcket.mobile`
   - Android 패키지명: `app.pawcket.mobile`
   - Android **키 해시** 등록 — debug·release 둘 다. EAS 관리 키스토어의 SHA-1은
     `eas credentials`로 확인한 뒤 base64로 변환한다:
     ```bash
     echo "<SHA1-HEX>" | tr -d ':' | xxd -r -p | openssl base64
     ```
4. **카카오 로그인** → 활성화 `ON`
5. **카카오 로그인 → 고급 → OpenID Connect** 활성화 `ON`
   — **이걸 켜야 idToken이 내려온다.** 끄면 SDK는 성공을 반환하면서 idToken만 비우고,
   앱은 `OIDC_DISABLED` 문구를 띄운다
6. **동의항목** → 닉네임 필수, 이메일 선택 (이메일은 비즈 앱 검수가 필요할 수 있다)
7. **보안** → Client Secret 발급 → `ON`
8. Supabase 대시보드 → Authentication → Providers → **Kakao** 활성화
   - Client ID: **REST API 키** (네이티브 앱 키 아님 — 위 ⚠️1)
   - Client Secret: 7번에서 발급한 값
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

preview·production 두 Supabase 프로젝트 모두에 provider를 설정해야 한다
(Apple도 두 곳 다 활성화돼 있다).

```bash
eas env:create --environment production --name EXPO_PUBLIC_KAKAO_APP_KEY --value <네이티브앱키>
eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID --value <iOS클라이언트ID>
eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value <웹클라이언트ID>
```

그다음:

```bash
npm run preflight:release
```

세 변수가 빠져 있으면 여기서 실패한다. 통과하면 dev-client를 다시 빌드해야 한다 —
네이티브 모듈이 추가됐으므로 기존 빌드에는 들어 있지 않다.

```bash
npx expo run:ios --device
```
