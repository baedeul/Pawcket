// Presentation: 발견 탭 — 펫 검색·챌린지·추천 펫 (PRD v2.0 §7.4, Design v2.0 §5.1)
// 게이트 3에서 지역(Nearby)·길동물 공동 프로필이 이 탭에 추가된다.
import { useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { discoverService } from '../services/discover-service';
import { AnimalMapSection } from '@/features/care/components/AnimalMapSection';
import { careService } from '@/features/care/care-singleton';
import type { NearbyAnimal } from '@/features/care/services/care-service';
import { AnimalProfileScreen } from '@/features/care/screens/AnimalProfileScreen';
import { RegisterAnimalScreen } from '@/features/care/screens/RegisterAnimalScreen';
import { useCareLocation } from '@/features/care/use-care-location';
import { challengeService } from '@/features/challenges/services/challenge-service';
import { ChallengeCard } from '@/features/challenges/components/ChallengeCard';
import { useActivePet } from '@/features/pets/active-pet-context';
import { PetPublicProfileModal } from '@/features/pets/components/PetPublicProfileModal';
import { petService } from '@/features/pets/services/pet-service';
import type { PetPublicProfile } from '@/features/pets/services/pet-service';
import { Screen } from '@/components/Screen';
import { formatApproxDistance } from '@/domain/animal-distance';
import { colors, fonts, radius } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

export function DiscoverScreen() {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  const [query, setQuery] = useState('');
  const [profilePet, setProfilePet] = useState<string | null>(null);
  // 발견 탭은 두 세그먼트다: 기존 펫·챌린지 / 주변 길동물 (PRD v2.1 §7.4)
  const [segment, setSegment] = useState<'pets' | 'animals'>('pets');
  const [profileAnimal, setProfileAnimal] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const { state: locationState, request: requestLocation } = useCareLocation();
  const myCoords = locationState.status === 'ready' ? locationState.coords : null;

  const myPetsQuery = useQuery({
    queryKey: ['pets'],
    queryFn: async () => {
      const result = await petService.listMyPets();
      return result.ok ? result.value : [];
    },
  });

  const searchQuery = useQuery({
    queryKey: ['discover-search', query],
    enabled: query.trim().length >= 2,
    queryFn: async () => {
      const result = await discoverService.searchPets(query);
      return result.ok ? result.value : [];
    },
  });

  const recommendedQuery = useQuery({
    queryKey: ['discover-recommended', (myPetsQuery.data ?? []).map((p) => p.id).join(',')],
    queryFn: async () => {
      const result = await discoverService.listRecommended(
        (myPetsQuery.data ?? []).map((p) => p.id),
      );
      return result.ok ? result.value : [];
    },
  });

  // 주변 길동물 — 위치 권한은 P4-b에서 붙는다. 스파이크는 기본 지역으로 조회한다.
  const nearbyQuery = useQuery({
    queryKey: ['care-nearby', myCoords?.lat, myCoords?.lng],
    enabled: segment === 'animals',
    queryFn: async () => {
      // 위치 동의 전에는 서버가 조회를 거부한다(0030). 그때 빈 배열만 돌려주면 화면이
      // "근처에 아이가 없어요"라고 거짓말을 한다 — 사정을 구분해서 넘긴다.
      const result = await careService.listNearby(myCoords ?? { lat: 37.5665, lng: 126.978 });
      if (result.ok) return { items: result.value, needsConsent: false };
      return {
        items: [] as NearbyAnimal[],
        needsConsent: result.error.code === 'CONSENT_REQUIRED',
      };
    },
  });

  const openAnimals = async () => {
    setSegment('animals');
    if (locationState.status === 'idle') await requestLocation();
  };

  const foundingQuery = useQuery({
    queryKey: ['discover-founding'],
    queryFn: async () => {
      const result = await discoverService.listFoundingPets();
      return result.ok ? result.value : [];
    },
  });

  const challengesQuery = useQuery({
    queryKey: ['challenges-active'],
    queryFn: async () => {
      const result = await challengeService.listActive();
      return result.ok ? result.value : [];
    },
  });

  const participationsQuery = useQuery({
    queryKey: ['challenge-participations', activePetId],
    enabled: activePetId != null,
    queryFn: async () => {
      const result = await challengeService.myParticipations(activePetId!);
      return result.ok ? result.value : new Set<string>();
    },
  });

  const joinChallenge = async (challengeId: string, slug: string) => {
    if (!activePetId) {
      Alert.alert('반려동물을 먼저 등록해 주세요', '챌린지는 내 펫 명의로 참가해요.');
      return;
    }
    const result = await challengeService.join(challengeId, activePetId, slug);
    if (!result.ok) {
      Alert.alert('참가 실패', result.error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['challenge-participations'] });
    queryClient.invalidateQueries({ queryKey: ['challenges-active'] });
    Alert.alert('참가 완료!', '홈에서 챌린지 태그로 인증 게시물을 올려보세요.');
  };

  const searching = query.trim().length >= 2;
  const listData =
    segment !== 'pets' ? [] : searching ? (searchQuery.data ?? []) : (recommendedQuery.data ?? []);

  return (
    <Screen>
      <FlatList
        data={listData}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            <Text style={styles.title}>발견</Text>
            <View style={styles.segments}>
              <Pressable
                testID="discover-seg-pets"
                onPress={() => setSegment('pets')}
                style={[styles.segment, segment === 'pets' && styles.segmentOn]}
              >
                <Text style={[styles.segmentText, segment === 'pets' && styles.segmentTextOn]}>
                  펫·챌린지
                </Text>
              </Pressable>
              <Pressable
                testID="discover-seg-animals"
                onPress={() => void openAnimals()}
                style={[styles.segment, segment === 'animals' && styles.segmentOn]}
              >
                <Text style={[styles.segmentText, segment === 'animals' && styles.segmentTextOn]}>
                  주변 길동물
                </Text>
              </Pressable>
            </View>

            {segment === 'animals' && (
              <>
                <AnimalMapSection animals={nearbyQuery.data?.items ?? []} center={myCoords} />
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
                <Text style={styles.sectionTitle}>주변에서 발견된 아이들</Text>
                {(nearbyQuery.data?.items ?? []).length === 0 && (
                  <Text style={styles.emptyText} testID="care-nearby-empty">
                    {nearbyQuery.isLoading
                      ? '주변을 살펴보는 중…'
                      : nearbyQuery.data?.needsConsent
                        ? '주변 아이들을 보려면 위치 사용에 동의해 주세요.'
                        : '아직 이 근처에 기록된 아이가 없어요.'}
                  </Text>
                )}
                {(nearbyQuery.data?.items ?? []).map((a) => (
                  <Pressable
                    key={a.id}
                    style={styles.animalCard}
                    testID={`animal-card-${a.handle}`}
                    onPress={() => setProfileAnimal(a.id)}
                  >
                    <Text style={styles.petName}>
                      {a.species === 'cat' ? '🐈' : '🐕'} {a.name}
                    </Text>
                    <Text style={styles.petMeta}>
                      {formatApproxDistance(a.approx_distance_m)}
                      {a.area_label ? ` · ${a.area_label}` : ''}
                    </Text>
                    <Text style={styles.petMeta}>
                      👥 함께 기록하는 사람 {a.contributor_count}명 · 📖 기록 {a.sighting_count}개
                    </Text>
                    <Text style={styles.petMeta}>
                      {a.fed_today ? '🍚 오늘 밥 먹음' : '🍚 오늘 급식 기록 없음'} ·{' '}
                      {a.watered_today ? '💧 물 확인됨' : '💧 물 확인 필요'}
                    </Text>
                  </Pressable>
                ))}
              </>
            )}
            {segment === 'pets' && (
            <TextInput
              style={styles.search}
              placeholder="펫 이름이나 @handle로 검색"
              autoCapitalize="none"
              value={query}
              onChangeText={setQuery}
              testID="discover-search-input"
              accessibilityLabel="펫 검색"
            />
            )}

            {segment === 'pets' && !searching && (
              <>
                <Text style={styles.sectionTitle}>진행 중인 챌린지</Text>
                {(challengesQuery.data ?? []).length === 0 ? (
                  <Text style={styles.emptyText}>진행 중인 챌린지가 없어요. 곧 열려요!</Text>
                ) : (
                  (challengesQuery.data ?? []).map((c) => (
                    <View key={c.id} style={styles.challengeItem}>
                      <ChallengeCard
                        challenge={c}
                        joined={participationsQuery.data?.has(c.id) ?? false}
                        onJoin={() => void joinChallenge(c.id, c.slug)}
                      />
                    </View>
                  ))
                )}
                {(foundingQuery.data ?? []).length > 0 && (
                  <View testID="discover-founding">
                    <Text style={styles.sectionTitle}>Founding Pets 🐾</Text>
                    <Text style={styles.foundingSub}>파켓의 시작을 함께한 친구들이에요.</Text>
                    <FlatList
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      data={foundingQuery.data ?? []}
                      keyExtractor={(p) => p.id}
                      contentContainerStyle={styles.foundingRow}
                      renderItem={({ item }) => (
                        <Pressable
                          style={styles.foundingChip}
                          onPress={() => setProfilePet(item.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Founding Pet ${item.name} 프로필 보기`}
                        >
                          {item.avatar_path ? (
                            <Image
                              source={{ uri: MEDIA_BASE + item.avatar_path }}
                              style={styles.foundingAvatar}
                            />
                          ) : (
                            <View style={[styles.foundingAvatar, styles.petAvatarFallback]}>
                              <Text style={styles.petAvatarFace}>•ᴥ•</Text>
                            </View>
                          )}
                          <Text style={styles.foundingName} numberOfLines={1}>
                            {item.name}
                          </Text>
                        </Pressable>
                      )}
                    />
                  </View>
                )}
                <Text style={styles.sectionTitle}>새 친구를 만나보세요</Text>
              </>
            )}
            {segment === 'pets' && searching && (
              <Text style={styles.sectionTitle}>검색 결과</Text>
            )}
          </>
        }
        renderItem={({ item }) => (
          <PetListRow pet={item} onPress={() => setProfilePet(item.id)} />
        )}
        ListEmptyComponent={
          segment === 'pets' ? (
            <Text style={styles.emptyText}>
              {searching ? '검색 결과가 없어요.' : '아직 추천할 친구가 없어요.'}
            </Text>
          ) : null
        }
      />
      <PetPublicProfileModal petId={profilePet} onClose={() => setProfilePet(null)} />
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

function PetListRow({ pet, onPress }: { pet: PetPublicProfile; onPress: () => void }) {
  return (
    <Pressable
      style={styles.petRow}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${pet.name} 프로필 보기`}
    >
      {pet.avatar_path ? (
        <Image source={{ uri: MEDIA_BASE + pet.avatar_path }} style={styles.petAvatar} />
      ) : (
        <View style={[styles.petAvatar, styles.petAvatarFallback]}>
          <Text style={styles.petAvatarFace}>•ᴥ•</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.petName}>
          {pet.name} {pet.is_official ? '✔' : ''}
        </Text>
        <Text style={styles.petMeta}>
          @{pet.handle} · {pet.species === 'dog' ? '강아지' : '고양이'}
          {pet.breed ? ` · ${pet.breed}` : ''}
        </Text>
      </View>
      <Text style={styles.petFollowers}>팔로워 {pet.follower_count}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 8 },
  search: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.card,
    padding: 12,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
    backgroundColor: colors.card,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginTop: 20,
    marginBottom: 10,
  },
  challengeItem: { marginBottom: 8 },
  segments: { flexDirection: 'row', gap: 8, marginTop: 12 },
  segment: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  segmentOn: { backgroundColor: colors.surfaceGreen, borderColor: colors.primary },
  segmentText: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  segmentTextOn: { color: colors.primary },
  registerButton: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    alignItems: 'center',
  },
  registerText: { fontFamily: fonts.medium, fontSize: 14, color: colors.primary },
  animalCard: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.card,
    padding: 12,
    marginBottom: 8,
    backgroundColor: colors.card,
    gap: 2,
  },
  foundingSub: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: -6,
    marginBottom: 10,
  },
  foundingRow: { gap: 14, paddingBottom: 4 },
  foundingChip: { alignItems: 'center', width: 64 },
  foundingAvatar: { width: 56, height: 56, borderRadius: 20 },
  foundingName: {
    fontSize: 11,
    fontFamily: fonts.medium,
    color: colors.textPrimary,
    marginTop: 4,
    maxWidth: 64,
  },
  petRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.cardBorder,
  },
  petAvatar: { width: 44, height: 44, borderRadius: 16 },
  petAvatarFallback: {
    backgroundColor: colors.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  petAvatarFace: { color: colors.creamOverlay, fontSize: 13 },
  petName: { fontSize: 15, fontFamily: fonts.medium, color: colors.textPrimary },
  petMeta: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  petFollowers: { fontSize: 11, fontFamily: fonts.regular, color: colors.textSecondary },
  emptyText: {
    paddingVertical: 16,
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
});
