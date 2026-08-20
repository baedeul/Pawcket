import { describe, expect, it } from 'vitest';

import { scatterInCircle, type LatLng } from '../pin-scatter';

const CENTER: LatLng = { lat: 37.5665, lng: 126.978 };

/** 산점과 중심의 평면 근사 거리(m) — scatter와 같은 환산을 써서 왕복 오차를 없앤다 */
function distanceMeters(a: LatLng, b: LatLng): number {
  const dNorth = (a.lat - b.lat) * 111320;
  const dEast = (a.lng - b.lng) * 111320 * Math.cos((b.lat * Math.PI) / 180);
  return Math.hypot(dNorth, dEast);
}

describe('scatterInCircle — 원 안의 결정적 산점', () => {
  it('같은 seed는 항상 같은 점을 준다 — 볼 때마다 핀이 움직이면 고장으로 보인다', () => {
    const a = scatterInCircle('88000000-0000-0000-0000-0000000000a1', CENTER, 300);
    const b = scatterInCircle('88000000-0000-0000-0000-0000000000a1', CENTER, 300);
    expect(a).toEqual(b);
  });

  it('다른 seed는 다른 점을 준다 — 겹치면 한 동네의 아이들이 한 핀으로 보인다', () => {
    const a = scatterInCircle('animal-a', CENTER, 300);
    const b = scatterInCircle('animal-b', CENTER, 300);
    expect(a).not.toEqual(b);
  });

  it('산점은 반경의 30~85% 사이다 — 중심(정확 지점으로 오독)도 가장자리도 피한다', () => {
    for (let i = 0; i < 200; i++) {
      const p = scatterInCircle(`seed-${i}`, CENTER, 500);
      const d = distanceMeters(p, CENTER);
      expect(d).toBeGreaterThanOrEqual(500 * 0.3 - 1e-6);
      expect(d).toBeLessThanOrEqual(500 * 0.85 + 1e-6);
    }
  });

  it('셀 중심 자체에는 절대 찍히지 않는다', () => {
    for (let i = 0; i < 50; i++) {
      const p = scatterInCircle(`seed-${i}`, CENTER, 300);
      expect(distanceMeters(p, CENTER)).toBeGreaterThan(80);
    }
  });

  it('고위도에서도 반경 안에 머문다 — 경도 환산은 위도에 따라 줄어든다', () => {
    const north: LatLng = { lat: 64.1, lng: -21.9 }; // 레이캬비크쯤
    for (let i = 0; i < 100; i++) {
      const p = scatterInCircle(`seed-${i}`, north, 300);
      const d = distanceMeters(p, north);
      expect(d).toBeLessThanOrEqual(300 * 0.85 + 1e-6);
    }
  });
});
