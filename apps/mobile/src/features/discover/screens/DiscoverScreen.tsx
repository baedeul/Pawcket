// Presentation: 발견 탭 = 주변 길동물 지도 (PRD v2.1 §7.4, 2026-08-22 리디자인)
//
// 시안: 큰 제목 "발견" + 부제, 라운드 지도 카드(개인정보 배지·흐린 원·얼굴형 핀), 아래
// "새 친구를 기록해요" 카드(사진 타일·종 선택·발견 기록하기). 핀을 누르면 공동 프로필.
//
// 위치 순서는 그대로다: 탭 최초 진입 → 사전 설명 → 법정 동의(consents.location) →
// OS 권한 → 좌표 (PRD §12.1). 동의 전에는 서버가 조회 자체를 거부하므로(0030) 지도는
// 빈 채로 안내만 띄운다.
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { AnimalMapSection } from '@/features/care/components/AnimalMapSection';
import { careService } from '@/features/care/care-singleton';
import type { NearbyAnimal } from '@/features/care/services/care-service';
import { AnimalProfileScreen } from '@/features/care/screens/AnimalProfileScreen';
import { RegisterAnimalScreen } from '@/features/care/screens/RegisterAnimalScreen';
import { useCareLocation } from '@/features/care/use-care-location';
import { pickPhoto } from '@/lib/pick-photo';
import { Screen } from '@/components/Screen';
import { PillButton } from '@/components/ui';
import { IcCamera, IcShield } from '@/components/icons';
import { colors, fonts, radius, shadow } from '@/theme';

export function DiscoverScreen() {
  const queryClient = useQueryClient();
  const [profileAnimal, setProfileAnimal] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [species, setSpecies] = useState<'cat' | 'dog'>('cat');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const { state: locationState, request: requestLocation } = useCareLocation();
  const myCoords = locationState.status === 'ready' ? locationState.coords : null;

  useEffect(() => {
    if (locationState.status === 'idle') void requestLocation();
  }, []);

  const nearbyQuery = useQuery({
    queryKey: ['care-nearby', myCoords?.lat, myCoords?.lng],
    queryFn: async () => {
      const result = await careService.listNearby(myCoords ?? { lat: 37.5665, lng: 126.978 });
      if (result.ok) return { items: result.value, needsConsent: false };
      if (result.error.code === 'CONSENT_REQUIRED') {
        return { items: [] as NearbyAnimal[], needsConsent: true };
      }
      // 일시 오류를 빈 목록으로 삼키면 지도가 조용히 비어 보인다(E2E 흐름 14로 확인) —
      // 던져서 react-query 재시도를 타고, 끝내 실패하면 아래 "다시 시도" 오버레이가 뜬다.
      throw new Error(result.error.message);
    },
    retry: 3,
  });

  const openRegister = () => {
    if (!myCoords) {
      void requestLocation().then((s) => {
        if (s.status === 'ready') setRegistering(true);
      });
      return;
    }
    setRegistering(true);
  };

  return (
    <Screen backdrop>
      <View style={styles.titleBlock}>
        <Text style={styles.title}>발견</Text>
        <Text style={styles.subtitle}>우리 동네의 새로운 친구들</Text>
      </View>

      {/* 지도 카드 — 라운드 모서리, 개인정보 배지는 지도 컴포넌트가 그린다 */}
      <View style={styles.mapCard}>
        <AnimalMapSection
          animals={nearbyQuery.data?.items ?? []}
          center={myCoords}
          onAnimalPress={setProfileAnimal}
        />
        {nearbyQuery.isError && !nearbyQuery.isFetching && (
          <View style={styles.consentOverlay} testID="care-nearby-error">
            <Text style={styles.consentText}>주변 아이들을 불러오지 못했어요.</Text>
            <PillButton title="다시 시도" small onPress={() => void nearbyQuery.refetch()} />
          </View>
        )}
        {nearbyQuery.data?.needsConsent && (
          <View style={styles.consentOverlay} testID="care-nearby-empty">
            <Text style={styles.consentText}>주변 아이들을 보려면 위치 사용에 동의해 주세요.</Text>
            <PillButton
              title="위치 사용 동의하기"
              small
              onPress={() => {
                void requestLocation().then((s) => {
                  if (s.status === 'ready') void queryClient.invalidateQueries({ queryKey: ['care-nearby'] });
                });
              }}
            />
          </View>
        )}
      </View>

      {/* 새 친구 기록 카드 */}
      <View style={styles.sheet}>
        <View style={styles.sheetHandle} />
        <Text style={styles.sheetTitle}>새 친구를 기록해요</Text>
        <View style={styles.sheetRow}>
          <Pressable
            style={styles.photoTile}
            onPress={() => void pickPhoto().then((uri) => uri && setPhotoUri(uri))}
            accessibilityRole="button"
            accessibilityLabel="발견한 아이 사진 추가"
          >
            <IcCamera width={28} height={28} color={photoUri ? colors.primary : colors.textSecondary} />
            {photoUri && <View style={styles.photoDot} />}
          </Pressable>
          <View style={styles.speciesBox}>
            {(['cat', 'dog'] as const).map((s) => (
              <Pressable
                key={s}
                style={[styles.speciesOpt, species === s && styles.speciesOptOn]}
                onPress={() => setSpecies(s)}
                accessibilityRole="button"
                accessibilityState={{ selected: species === s }}
                accessibilityLabel={s === 'cat' ? '고양이' : '강아지'}
              >
                <Text style={[styles.speciesText, species === s && styles.speciesTextOn]}>
                  {s === 'cat' ? '🐈 고양이' : '🐕 강아지'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.privacyRow}>
          <IcShield width={18} height={18} color={colors.primary} />
          <Text style={styles.privacyText}>내 정확한 위치는 공개되지 않아요</Text>
        </View>
        <PillButton
          title="발견 기록하기"
          onPress={openRegister}
          testID="care-register-entry"
          accessibilityLabel="새 동물 발견하기"
        />
      </View>

      <AnimalProfileScreen animalId={profileAnimal} onClose={() => setProfileAnimal(null)} />
      <RegisterAnimalScreen
        visible={registering}
        coords={myCoords}
        initialSpecies={species}
        initialPhoto={photoUri}
        onClose={() => setRegistering(false)}
        onRegistered={(id) => {
          setRegistering(false);
          setPhotoUri(null);
          queryClient.invalidateQueries({ queryKey: ['care-nearby'] });
          // 등록자는 첫 contributor다 — 우상단 스위처·프로필 탭의 "돌보는 길동물"에
          // 바로 별명으로 떠야 한다(시뮬레이터로 확인: 무효화 없이는 다음 앱 재시작까지 안 보였다).
          queryClient.invalidateQueries({ queryKey: ['my-cared-animals'] });
          setProfileAnimal(id);
        }}
        onSameAnimal={(id) => {
          // "같은 동물이에요" — 새 프로필을 만들지 않고 그 아이의 기록에 이어간다 (PRD v2.1 §10.1)
          setRegistering(false);
          setPhotoUri(null);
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
              // 목격 기록으로 contributor가 된다 — 스위처 목록에도 반영
              queryClient.invalidateQueries({ queryKey: ['my-cared-animals'] });
            });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleBlock: { alignItems: 'center', paddingTop: 6, paddingBottom: 12, marginHorizontal: 64 },
  title: { fontSize: 34, fontFamily: fonts.bold, color: colors.textPrimary },
  subtitle: { fontSize: 15, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  mapCard: {
    flex: 1,
    marginHorizontal: 16,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: colors.card,
    ...shadow.card,
  },
  consentOverlay: {
    position: 'absolute',
    left: 20,
    right: 20,
    top: '35%',
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: 20,
    alignItems: 'center',
    gap: 12,
    ...shadow.float,
  },
  consentText: { fontSize: 14, fontFamily: fonts.regular, color: colors.textPrimary, textAlign: 'center' },
  sheet: {
    marginTop: -24,
    backgroundColor: colors.cardSoft,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 12,
    ...shadow.float,
  },
  sheetHandle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.cardBorder },
  sheetTitle: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary, textAlign: 'center' },
  sheetRow: { flexDirection: 'row', gap: 12 },
  photoTile: {
    width: 76,
    height: 76,
    borderRadius: radius.card,
    backgroundColor: colors.checkIdle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoDot: { position: 'absolute', right: 8, top: 8, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  speciesBox: {
    flex: 1,
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    padding: 6,
    gap: 6,
  },
  speciesOpt: { flex: 1, borderRadius: radius.card - 4, alignItems: 'center', justifyContent: 'center' },
  speciesOptOn: { backgroundColor: colors.surfaceGreen },
  speciesText: { fontSize: 15, fontFamily: fonts.medium, color: colors.textSecondary },
  speciesTextOn: { color: colors.primaryDeep, fontFamily: fonts.bold },
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  privacyText: { fontSize: 14, fontFamily: fonts.regular, color: colors.textPrimary },
});
