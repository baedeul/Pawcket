// Presentation: 발견 탭 지도 — 흐린 원 + 원 안의 산점 핀 (PRD v2.2 §7.4·§12.1)
//
// ★설계 계약(2026-08-19 개정 2차): 핀은 **원 안의 결정적 산점**에 찍는다.
// 셀 중심에 그대로 찍으면 "여기가 그 지점"으로 읽히므로, 동물 id에서 해시로 파생한
// 산점(pin-scatter — 반경의 30~85%)에 둔다. 같은 아이는 항상 같은 자리다.
// 데이터 노출은 늘지 않는다 — 서버(community_animal_cards)가 셀 중심 외에는 주지
// 않으므로 이 컴포넌트는 받은 것 이상을 그릴 수 없고, 계약은 여전히 데이터 모델로
// 강제된다(pgTAP 20 노출면 감사). 원과 캡션("정확한 위치는 공개되지 않아요")을
// 병기한다. 원의 중심은 셀 중심 그대로다 — 원은 "이 근처" 범위 표현이다.
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker, PROVIDER_DEFAULT } from 'react-native-maps';

import type { NearbyAnimal } from '../services/care-service';
import { scatterInCircle } from '@/domain/pin-scatter';
import { colors, fonts } from '@/theme';

interface Props {
  animals: NearbyAnimal[];
  /** 사용자 위치 — 없으면 첫 동물 셀, 그것도 없으면 기본 지역 */
  center?: { lat: number; lng: number } | null;
  /** 핀 탭 → 공동 프로필. 지도가 유일한 진입점이므로 사실상 필수다. */
  onAnimalPress?: (animalId: string) => void;
}

/** '~300m' | '~500m' → 미터. 서버가 주는 버킷 외의 값은 보수적으로 500m. */
function radiusMeters(bucket: string | null): number {
  if (bucket === '~300m') return 300;
  return 500;
}

const FALLBACK = { lat: 37.5665, lng: 126.978 }; // 위치 권한 전 초기 화면 (서울시청)

export function AnimalMapSection({ animals, center, onAnimalPress }: Props) {
  const cells = animals.filter((a) => a.cell_lat != null && a.cell_lng != null);
  const mapRef = useRef<MapView>(null);

  // 사용자 위치와 핀이 전부 들어오게 영역을 잡는다. 지도가 화면 전부가 됐으므로
  // "핀이 화면 밖에 있어서 아무것도 안 보이는" 첫인상이 가장 나쁜 실패다.
  const region = useMemo(() => {
    const points = cells.map((a) => ({ lat: a.cell_lat!, lng: a.cell_lng! }));
    if (center) points.push(center);
    if (points.length === 0) {
      return { latitude: FALLBACK.lat, longitude: FALLBACK.lng, latitudeDelta: 0.02, longitudeDelta: 0.02 };
    }
    const lats = points.map((p) => p.lat);
    const lngs = points.map((p) => p.lng);
    const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const midLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
    return {
      latitude: midLat,
      longitude: midLng,
      // 1.6배 여유 — 가장자리 핀이 캡션·버튼에 가리지 않게. 최소 델타는 원(≤500m)이 보이는 수준.
      latitudeDelta: Math.max(0.015, (Math.max(...lats) - Math.min(...lats)) * 1.6),
      longitudeDelta: Math.max(0.015, (Math.max(...lngs) - Math.min(...lngs)) * 1.6),
    };
  }, [JSON.stringify(cells.map((a) => a.id)), center?.lat, center?.lng]);

  // region을 controlled prop으로 주면 재렌더마다 지도가 그 값으로 스냅백한다 —
  // 사용자가 팬한 지도가 쿼리 refetch 한 번에 제자리로 튀고, 핀 탭 제스처와도
  // 경합한다(실행으로 확인: 탭이 COMPLETED인데 onPress 미발화). 데이터가 바뀔 때만
  // 명령형으로 이동한다.
  useEffect(() => {
    mapRef.current?.animateToRegion(region, 350);
  }, [region]);

  return (
    <View style={styles.wrap} testID="care-map">
      <MapView
        ref={mapRef}
        provider={PROVIDER_DEFAULT}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        showsUserLocation={center != null}
        showsMyLocationButton={false}
        toolbarEnabled={false}
      >
        {cells.map((a) => (
          <Circle
            key={`c-${a.id}`}
            center={{ latitude: a.cell_lat!, longitude: a.cell_lng! }}
            radius={radiusMeters(a.radius_bucket)}
            strokeColor="rgba(47,111,89,0.45)"
            fillColor="rgba(47,111,89,0.14)"
          />
        ))}
        {cells.map((a) => (
          <Marker
            key={`m-${a.id}`}
            // 핀 = 원 안의 결정적 산점. 셀 중심(원 중심)이 아니다 — 정확 지점으로
            // 오독되는 것을 막는다. 정확 좌표는 애초에 클라이언트에 오지 않는다.
            coordinate={(() => {
              const p = scatterInCircle(
                a.id,
                { lat: a.cell_lat!, lng: a.cell_lng! },
                radiusMeters(a.radius_bucket),
              );
              return { latitude: p.lat, longitude: p.lng };
            })()}
            title={a.name}
            onPress={() => onAnimalPress?.(a.id)}
            // 첫 탭이 선택(콜아웃)으로만 끝나는 경우가 있다 — 콜아웃 탭도 같은 곳으로
            onCalloutPress={() => onAnimalPress?.(a.id)}
            testID={`animal-pin-${a.handle}`}
            accessibilityLabel={`${a.name} 프로필 보기`}
          >
            {/* 테두리 색으로도 종을 구분한다 — 이 시뮬레이터 런타임처럼 이모지 폰트가
                없는 환경에서도(실기기는 정상) 고양이/강아지가 갈리게. */}
            <View style={[styles.pin, a.species === 'dog' && styles.pinDog]}>
              <Text style={styles.pinEmoji}>{a.species === 'cat' ? '🐈' : '🐕'}</Text>
            </View>
          </Marker>
        ))}
      </MapView>
      <View style={styles.caption} pointerEvents="none">
        <Text style={styles.captionText}>
          이 근처에서 자주 발견돼요 · 정확한 위치는 공개되지 않아요
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // 지도가 화면을 채운다 — 라운딩·마진 없이 가장자리까지
  wrap: { flex: 1 },
  caption: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(17,23,20,0.62)',
  },
  captionText: { color: colors.creamOverlay, fontFamily: fonts.regular, fontSize: 11 },
  pin: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    // 지도 위에서 떠 보이게 — 그림자 없으면 타일과 붙어 보인다
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  // 강아지는 따뜻한 갈색 — 테마에 없는 1회성 색이라 리터럴로 둔다(지도 원 rgba와 같은 취급)
  pinDog: { borderColor: '#b5803a' },
  pinEmoji: { fontSize: 20 },
});
