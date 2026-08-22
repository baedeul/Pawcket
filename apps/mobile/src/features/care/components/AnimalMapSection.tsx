// Presentation: 발견 탭 지도 — 흐린 원 + 원 안을 돌아다니는 핀 (PRD v2.2 §7.4·§12.1)
//
// ★설계 계약(2026-08-20 개정 3차): 핀은 원 안의 결정적 경유점들 사이를 **천천히
// 배회**한다 — 길동물이 그 근처를 돌아다니는 것처럼. 경유점은 전부 동물 id+걸음
// 번호에서 해시로 파생한다(pin-scatter — 반경의 30~85%): 진짜 난수가 아니므로
// 같은 아이는 언제나 같은 경로를 걷고, "볼 때마다 다른 위치"로 읽히지 않는다.
// 데이터 노출은 늘지 않는다 — 서버(community_animal_cards)가 셀 중심 외에는 주지
// 않으므로 이 컴포넌트는 받은 것 이상을 그릴 수 없고, 경로의 어느 점도 실제
// 위치가 아니다. 계약은 여전히 데이터 모델로 강제된다(pgTAP 20 노출면 감사).
// 원과 캡션("정확한 위치는 공개되지 않아요")을 병기한다. 원의 중심은 셀 중심
// 그대로다 — 원은 "이 근처" 범위 표현이다.
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, {
  AnimatedRegion,
  Circle,
  MarkerAnimated,
  PROVIDER_DEFAULT,
} from 'react-native-maps';

import type { NearbyAnimal } from '../services/care-service';
import { scatterInCircle, seedFraction } from '@/domain/pin-scatter';
import { IcShield } from '@/components/icons';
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

// 배회 리듬 — 한 걸음 걷고(WALK) 잠깐 서 있는다(PAUSE). 시작 위상은 아이마다
// 어긋난다: 전부 동시에 출발하면 산책이 아니라 군무처럼 보인다.
const WALK_MS = 7000;
const PAUSE_MS = 2500;
const PHASE_SPREAD_MS = 4000;

// 원 안을 배회하는 핀. 경유점은 `${id}#걸음번호` 해시로 파생 — 결정적 경로다.
// Animated 좌표는 리렌더와 무관하게 네이티브 마커를 움직이므로, 지도의
// animateToRegion(팬·확대)과 경합하지 않는다.
function WanderingMarker({
  animal,
  onPress,
}: {
  animal: NearbyAnimal;
  onPress?: (animalId: string) => void;
}) {
  const center = { lat: animal.cell_lat!, lng: animal.cell_lng! };
  const radius = radiusMeters(animal.radius_bucket);
  const start = scatterInCircle(animal.id, center, radius);
  const coord = useRef(
    new AnimatedRegion({
      latitude: start.lat,
      longitude: start.lng,
      latitudeDelta: 0,
      longitudeDelta: 0,
    }),
  ).current;

  useEffect(() => {
    let cancelled = false;
    let step = 1;
    let timer: ReturnType<typeof setTimeout>;
    const walk = () => {
      if (cancelled) return;
      const next = scatterInCircle(`${animal.id}#${step}`, center, radius);
      step += 1;
      coord
        .timing({
          latitude: next.lat,
          longitude: next.lng,
          latitudeDelta: 0,
          longitudeDelta: 0,
          duration: WALK_MS,
          useNativeDriver: false, // AnimatedRegion은 네이티브 드라이버 미지원
          // 타입이 RN TimingAnimationConfig를 상속해 요구할 뿐, 런타임은 축별
          // 좌표(latitude 등)로 toValue를 덮어쓴다 — 값은 쓰이지 않는다.
          toValue: 0,
        })
        .start(({ finished }) => {
          if (finished && !cancelled) timer = setTimeout(walk, PAUSE_MS);
        });
    };
    timer = setTimeout(walk, seedFraction(animal.id) * PHASE_SPREAD_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      coord.stopAnimation(() => {});
    };
    // 셀 좌표·반경은 animal.id에 종속 — id가 같으면 경로도 같다
  }, [animal.id]);
  return (
    <MarkerAnimated
      coordinate={coord}
      title={animal.display_name}
      onPress={() => onPress?.(animal.id)}
      // 첫 탭이 선택(콜아웃)으로만 끝나는 경우가 있다 — 콜아웃 탭도 같은 곳으로
      onCalloutPress={() => onPress?.(animal.id)}
      testID={`animal-pin-${animal.handle}`}
      accessibilityLabel={`${animal.display_name} 프로필 보기`}
    >
      {/* 테두리 색으로도 종을 구분한다 — 이 시뮬레이터 런타임처럼 이모지 폰트가
          없는 환경에서도(실기기는 정상) 고양이/강아지가 갈리게. */}
      <View style={styles.pinWrap}>
        <View style={[styles.pin, animal.species === 'dog' && styles.pinDog]}>
          <Text style={styles.pinEmoji}>{animal.species === 'cat' ? '🐱' : '🐶'}</Text>
        </View>
        <View style={[styles.pinTail, animal.species === 'dog' && styles.pinTailDog]} />
      </View>
    </MarkerAnimated>
  );
}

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
          <WanderingMarker key={`m-${a.id}`} animal={a} onPress={onAnimalPress} />
        ))}
      </MapView>
      <View style={styles.caption} pointerEvents="none">
        <IcShield width={16} height={16} color="#ffffff" />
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
    left: 12,
    top: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(47,111,89,0.92)',
  },
  captionText: { color: '#ffffff', fontFamily: fonts.medium, fontSize: 11 },
  // 얼굴형 핀 — 흰 원 + 아래 꼬리. 종별 테두리 색.
  pinWrap: { alignItems: 'center' },
  pin: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.card,
    borderWidth: 2.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  pinDog: { borderColor: '#b5803a' },
  pinTail: {
    width: 12,
    height: 12,
    marginTop: -7,
    backgroundColor: colors.primary,
    transform: [{ rotate: '45deg' }],
    borderRadius: 2,
  },
  pinTailDog: { backgroundColor: '#b5803a' },
  pinEmoji: { fontSize: 24 },
});
