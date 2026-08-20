// Domain: 지도 핀 산점 — 원 안의 무작위처럼 보이는, 그러나 결정적인 위치 (PRD v2.2 §12.1)
//
// 핀을 셀 중심에 그대로 찍으면 "여기가 그 지점"으로 읽힌다. 그래서 핀은 흐린 원
// **안쪽의 산점**에 찍는다. 다만 진짜 난수는 쓰지 않는다:
//   · 매 렌더마다 핀이 널뛰면 화면이 고장 나 보이고,
//   · "볼 때마다 위치가 바뀐다"는 것 자체가 재랜덤화 금지 원칙(§12.1)의 정신과 어긋난다
//     — 클라이언트는 셀 중심밖에 모르므로 평균을 내도 셀 중심만 나오지만,
//       원칙의 겉모습까지 지키는 편이 설명 비용이 없다.
// 그래서 동물 id에서 해시로 파생한 **결정적 산점**을 쓴다. 같은 아이는 언제 어디서
// 보든 같은 자리에 뜨고, 그 자리는 셀 중심이 아니다.
//
// 입력 좌표는 셀 중심뿐이다 — 정확 좌표는 클라이언트에 오지 않으므로(0026 분리 테이블)
// 이 함수는 애초에 정확 위치를 흘릴 수 없다.

/** FNV-1a 32비트 — 시드 문자열을 [0,1) 두 개로 편다 */
function hash2(seed: string): [number, number] {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x5bd1e995;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((c << 1) | 1), 0x01000193) >>> 0;
  }
  return [h1 / 0x100000000, h2 / 0x100000000];
}

const EARTH_M_PER_DEG_LAT = 111320;

// 반경의 30~85% 사이 — 중심(정확 지점으로 오독)도, 가장자리(원 밖으로 보임)도 피한다
const R_MIN = 0.3;
const R_MAX = 0.85;

export interface LatLng {
  lat: number;
  lng: number;
}

/** seed에서 [0,1) 하나 — 핀 배회 모션의 시작 위상을 어긋나게 하는 용도 */
export function seedFraction(seed: string): number {
  return hash2(seed)[0];
}

/** 원(중심·반경) 안의 결정적 산점. 같은 seed는 항상 같은 점을 준다. */
export function scatterInCircle(
  seed: string,
  center: LatLng,
  radiusMeters: number,
): LatLng {
  const [u1, u2] = hash2(seed);
  // sqrt(u)로 면적 균등 — 없으면 중심 쪽으로 몰린다
  const r = radiusMeters * (R_MIN + (R_MAX - R_MIN) * Math.sqrt(u1));
  const theta = 2 * Math.PI * u2;
  const dNorth = r * Math.cos(theta);
  const dEast = r * Math.sin(theta);
  return {
    lat: center.lat + dNorth / EARTH_M_PER_DEG_LAT,
    lng: center.lng + dEast / (EARTH_M_PER_DEG_LAT * Math.cos((center.lat * Math.PI) / 180)),
  };
}
