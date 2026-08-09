// Infrastructure: 멱등키 생성
//
// React Native(Hermes)에는 전역 crypto가 없다. expo/winter 런타임도 fetch·FormData·
// TextDecoder만 채워 넣고 crypto는 제공하지 않으며, 이 앱은 expo-crypto를 쓰지 않는다.
// 그래서 crypto.randomUUID()를 그대로 부르면 실기기에서 TypeError로 던진다.
// vitest는 Node에서 돌아 crypto가 있으므로 단위 테스트로는 잡히지 않았고, E2E 흐름 02에서
// "화면은 완료인데 서버에 기록이 없다"는 형태로 드러났다 (complete_routine 요청 자체가 없었다).
//
// expo-crypto를 추가하지 않는 이유: 새 네이티브 의존성은 기존 dev-client·preview 빌드를
// 즉시 깨뜨린다(재빌드 전까지 앱이 뜨지 않는다).
//
// Math.random 폴백으로 충분한 이유: 이 값은 서버 중복 제거용 멱등키일 뿐 비밀이 아니다.
// 추측 가능해도 남의 기록을 건드릴 수 없다 — complete_routine이 호출자 본인의 보호자
// 권한을 따로 검사한다. 필요한 성질은 충돌하지 않을 것, 하나뿐이다.

function randomHex(length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

/** RFC 4122 v4 형식의 UUID. 있으면 crypto.randomUUID, 없으면 Math.random 폴백. */
export function newIdempotencyKey(): string {
  const webCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof webCrypto?.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  // variant 비트는 8·9·a·b 중 하나여야 한다 (RFC 4122 §4.4)
  const variant = (8 + Math.floor(Math.random() * 4)).toString(16);
  return `${randomHex(8)}-${randomHex(4)}-4${randomHex(3)}-${variant}${randomHex(3)}-${randomHex(12)}`;
}
