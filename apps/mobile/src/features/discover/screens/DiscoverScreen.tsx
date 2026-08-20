// Presentation: 발견 탭 = 주변 길동물 지도 (PRD v2.1 §7.4, 2026-08-19 개정)
//
// 세그먼트를 걷어냈다 — 발견 탭은 이제 화면을 꽉 채운 지도 하나다. 주변 길동물이
// 종별 핀(🐈/🐕)으로 뜨고, 핀을 누르면 공동 프로필이 열린다. 카드 리스트는 없다.
//
// 펫 검색·챌린지·Founding은 삭제된 게 아니라 PetChallengeSection으로 이주 대기 중이다
// (다른 자리로 옮겨 다시 노출 예정). 이 화면은 그쪽을 아예 모른다.
//
// 위치 순서는 그대로다: 탭 최초 진입 → 사전 설명 → 법정 동의(consents.location) →
// OS 권한 → 좌표 (PRD §12.1 — 순서가 뒤바뀌면 동의 없이 수집한 위치가 된다).
// 동의 전에는 서버가 조회 자체를 거부하므로(0030) 지도는 빈 채로 안내만 띄운다.
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { AnimalMapSection } from '@/features/care/components/AnimalMapSection';
import { careService } from '@/features/care/care-singleton';
import type { NearbyAnimal } from '@/features/care/services/care-service';
import { AnimalProfileScreen } from '@/features/care/screens/AnimalProfileScreen';
import { RegisterAnimalScreen } from '@/features/care/screens/RegisterAnimalScreen';
import { useCareLocation } from '@/features/care/use-care-location';
import { Screen } from '@/components/Screen';
import { colors, fonts, radius } from '@/theme';

export function DiscoverScreen() {
  const queryClient = useQueryClient();
  const [profileAnimal, setProfileAnimal] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const { state: locationState, request: requestLocation } = useCareLocation();
  const myCoords = locationState.status === 'ready' ? locationState.coords : null;

  // 탭은 lazy 마운트라 최초 진입이 곧 마운트다 — 세그먼트 시절의 "최초 진입 시 요청"과
  // 같은 시점이다. 이미 동의·권한이 있으면 훅이 묻지 않고 좌표만 읽는다.
  useEffect(() => {
    if (locationState.status === 'idle') void requestLocation();
  }, []);

  const nearbyQuery = useQuery({
    queryKey: ['care-nearby', myCoords?.lat, myCoords?.lng],
    queryFn: async () => {
      // 위치 동의 전에는 서버가 조회를 거부한다(0030). 빈 배열만 돌려주면 화면이
      // "근처에 아이가 없어요"라고 거짓말을 한다 — 사정을 구분해서 넘긴다.
      const result = await careService.listNearby(myCoords ?? { lat: 37.5665, lng: 126.978 });
      if (result.ok) return { items: result.value, needsConsent: false };
      return {
        items: [] as NearbyAnimal[],
        needsConsent: result.error.code === 'CONSENT_REQUIRED',
      };
    },
  });

  return (
    <Screen>
      <Text style={styles.title}>발견</Text>

      <View style={styles.mapArea}>
        <AnimalMapSection
          animals={nearbyQuery.data?.items ?? []}
          center={myCoords}
          onAnimalPress={setProfileAnimal}
        />

        {/* 동의 전 — 지도는 배경으로 두고 이유와 다음 행동을 그 위에 얹는다 */}
        {nearbyQuery.data?.needsConsent && (
          <View style={styles.consentOverlay} testID="care-nearby-empty">
            <Text style={styles.consentText}>주변 아이들을 보려면 위치 사용에 동의해 주세요.</Text>
            <Pressable
              style={styles.consentButton}
              onPress={() => {
                void requestLocation().then((s) => {
                  if (s.status === 'ready') {
                    void queryClient.invalidateQueries({ queryKey: ['care-nearby'] });
                  }
                });
              }}
            >
              <Text style={styles.consentButtonText}>위치 사용 동의하기</Text>
            </Pressable>
          </View>
        )}

        <Pressable
          testID="care-register-entry"
          style={styles.registerButton}
          onPress={() => {
            if (!myCoords) {
              void requestLocation().then((s) => {
                if (s.status === 'ready') setRegistering(true);
              });
              return;
            }
            setRegistering(true);
          }}
        >
          <Text style={styles.registerText}>+ 새 동물 발견하기</Text>
        </Pressable>
      </View>

      <AnimalProfileScreen animalId={profileAnimal} onClose={() => setProfileAnimal(null)} />
      <RegisterAnimalScreen
        visible={registering}
        coords={myCoords}
        onClose={() => setRegistering(false)}
        onRegistered={(id) => {
          setRegistering(false);
          queryClient.invalidateQueries({ queryKey: ['care-nearby'] });
          setProfileAnimal(id);
        }}
        onSameAnimal={(id) => {
          // "같은 동물이에요" — 새 프로필을 만들지 않고 그 아이의 기록에 이어간다.
          // 지금 눈앞에서 보고 있으니 목격 자체가 사실이다: 프로필만 열고 끝내면
          // 사용자가 방금 확인해준 정보가 버려진다 (PRD v2.1 §10.1).
          setRegistering(false);
          setProfileAnimal(id);
          if (!myCoords) return;
          void careService
            .confirmSighting({ type: 'community_animal', id }, ['sighted'], myCoords)
            .then((r) => {
              if (!r.ok) {
                Alert.alert('목격을 기록하지 못했어요', r.error.message);
                return;
              }
              queryClient.invalidateQueries({ queryKey: ['care-nearby'] });
              queryClient.invalidateQueries({ queryKey: ['care-log', id] });
              queryClient.invalidateQueries({ queryKey: ['care-animal', id] });
            });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 22,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginTop: 8,
    marginBottom: 10,
    paddingHorizontal: 16,
  },
  // 제목 아래 전부가 지도다. 오버레이(동의·등록 버튼)는 이 영역 기준으로 띄운다.
  mapArea: { flex: 1 },
  registerButton: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 20,
    paddingVertical: 13,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  registerText: { fontFamily: fonts.medium, fontSize: 14, color: colors.primary },
  consentOverlay: {
    position: 'absolute',
    left: 24,
    right: 24,
    top: '35%',
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 20,
    alignItems: 'center',
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  consentText: {
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  consentButton: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  consentButtonText: { fontSize: 14, fontFamily: fonts.bold, color: colors.creamOverlay },
});
