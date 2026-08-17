// Presentation: 발견 탭 지도 — 흐린 영역만 (PRD v2.1 §7.4·§12.1)
//
// ★설계 계약: Marker(정확한 핀)를 절대 그리지 않는다. 길동물의 고정 좌표 공개는
// 포획·학대 유인으로 이어지므로, 표시할 수 있는 것은 셀 중심을 원점으로 한 흐린 원과
// 동네 라벨뿐이다. 서버도 셀 중심 외에는 주지 않으므로(community_animal_cards)
// 이 컴포넌트는 받은 것 이상을 그릴 수 없다 — 계약이 데이터 모델로 강제돼 있다.
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, PROVIDER_DEFAULT } from 'react-native-maps';

import type { NearbyAnimal } from '../services/care-service';
import { colors, fonts } from '@/theme';

interface Props {
  animals: NearbyAnimal[];
  /** 사용자 위치 — 없으면 첫 동물 셀, 그것도 없으면 기본 지역 */
  center?: { lat: number; lng: number } | null;
  height?: number;
}

/** '~300m' | '~500m' → 미터. 서버가 주는 버킷 외의 값은 보수적으로 500m. */
function radiusMeters(bucket: string | null): number {
  if (bucket === '~300m') return 300;
  return 500;
}

const FALLBACK = { lat: 37.5665, lng: 126.978 }; // 위치 권한 전 초기 화면 (서울시청)

export function AnimalMapSection({ animals, center, height = 220 }: Props) {
  const region = useMemo(() => {
    const withCell = animals.find((a) => a.cell_lat != null && a.cell_lng != null);
    const base =
      center ??
      (withCell ? { lat: withCell.cell_lat!, lng: withCell.cell_lng! } : FALLBACK);
    return {
      latitude: base.lat,
      longitude: base.lng,
      latitudeDelta: 0.02,
      longitudeDelta: 0.02,
    };
  }, [animals, center]);

  const circles = animals.filter((a) => a.cell_lat != null && a.cell_lng != null);

  return (
    <View style={[styles.wrap, { height }]} testID="care-map">
      <MapView
        provider={PROVIDER_DEFAULT}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        showsUserLocation={center != null}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        // 핀이 없으므로 탭 대상도 없다 — 카드 리스트가 진입점이다
        pointerEvents="none"
      >
        {circles.map((a) => (
          <Circle
            key={a.id}
            center={{ latitude: a.cell_lat!, longitude: a.cell_lng! }}
            radius={radiusMeters(a.radius_bucket)}
            strokeColor="rgba(47,111,89,0.45)"
            fillColor="rgba(47,111,89,0.14)"
          />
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
  wrap: { borderRadius: 17, overflow: 'hidden', marginTop: 12 },
  caption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(17,23,20,0.62)',
  },
  captionText: { color: colors.creamOverlay, fontFamily: fonts.regular, fontSize: 11 },
});
