// Infrastructure: 정적 app.json 위에 키 의존 플러그인만 조건부로 얹는다.
//
// Kakao·Google 플러그인은 prebuild 시점에 값을 요구한다 — kakao는 `kakaoAppKey`가 없으면
// iOS URL 스킴을 만들 수 없고, google은 `iosUrlScheme`이 없으면 plugin 자체가 throw한다
// (withGoogleSignIn.js `validateOptions`). app.json에 문자열로만 넣어두면 키가 없는 환경에서
// prebuild가 통째로 실패하고, 그러면 dev-client·E2E(CI 포함) 경로가 같이 죽는다.
//
// 그래서 env가 있을 때만 플러그인을 추가한다. 키가 없으면 소셜 버튼도 함께 숨으므로
// (auth-service.isKakaoAuthAvailable / isGoogleAuthAvailable) 빌드와 UI가 같은 조건으로 움직인다.
import type { ConfigContext, ExpoConfig } from 'expo/config';

/** 카카오 네이티브 앱 키. 시크릿이 아니다 — 어차피 바이너리에 박히고 iOS URL 스킴에도 노출된다. */
const KAKAO_APP_KEY = process.env.EXPO_PUBLIC_KAKAO_APP_KEY;

/**
 * Google iOS 클라이언트 ID (`<id>.apps.googleusercontent.com`).
 *
 * URL 스킴은 여기서 파생한다 — 스킴은 클라이언트 ID를 뒤집은 값이라 별도 env로 두면
 * 둘이 어긋났을 때 빌드는 통과하고 로그인만 조용히 실패한다. 하나만 받아서 파생시킨다.
 */
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

/**
 * Google Maps Android 키. app.json에 `${EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY}` 리터럴로 두면
 * app.json은 env를 치환하지 않아 매니페스트 병합이 `requires a placeholder substitution`으로
 * 죽는다(2026-09-08 Android 빌드 실측). 키가 있을 때만 `android.config.googleMaps`를 만들고,
 * 없으면 아예 빼서 meta-data 자체가 생기지 않게 한다 — 지도 타일만 안 뜨고 빌드는 통과한다
 * (Android E2E 01~06은 지도를 쓰지 않는다).
 */
const GOOGLE_MAPS_ANDROID_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY;

/** `123-abc.apps.googleusercontent.com` → `com.googleusercontent.apps.123-abc` */
function reversedClientId(clientId: string): string {
  return `com.googleusercontent.apps.${clientId.replace(/\.apps\.googleusercontent\.com$/, '')}`;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const plugins = [...(config.plugins ?? [])];

  if (KAKAO_APP_KEY) {
    plugins.push(['@react-native-seoul/kakao-login', { kakaoAppKey: KAKAO_APP_KEY }]);
  }
  if (GOOGLE_IOS_CLIENT_ID) {
    plugins.push([
      '@react-native-google-signin/google-signin',
      { iosUrlScheme: reversedClientId(GOOGLE_IOS_CLIENT_ID) },
    ]);
  }

  return {
    ...config,
    name: config.name ?? 'Pawcket',
    slug: config.slug ?? 'pawcket',
    plugins,
    android: {
      ...(config.android ?? {}),
      config: GOOGLE_MAPS_ANDROID_KEY
        ? { ...(config.android?.config ?? {}), googleMaps: { apiKey: GOOGLE_MAPS_ANDROID_KEY } }
        : config.android?.config,
      // Android App Links — 이게 없으면 assetlinks.json이 정상이어도 링크가 앱을 열지 못한다.
      // 서버는 이미 준비돼 있었고(도메인의 .well-known/assetlinks.json 200 + 실제 지문)
      // 앱만 "이 도메인을 받겠다"고 선언하지 않고 있었다.
      // ios의 associatedDomains(app.json)와 짝을 이룬다 — AASA가 여는 경로와 같게 유지할 것.
      intentFilters: [
        ...((config.android?.intentFilters as unknown[]) ?? []),
        {
          action: 'VIEW',
          autoVerify: true,
          data: [
            { scheme: 'https', host: 'pawcketapp.com', pathPrefix: '/p/' },
            { scheme: 'https', host: 'pawcketapp.com', pathPrefix: '/@' },
            { scheme: 'https', host: 'www.pawcketapp.com', pathPrefix: '/p/' },
            { scheme: 'https', host: 'www.pawcketapp.com', pathPrefix: '/@' },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
  };
};
