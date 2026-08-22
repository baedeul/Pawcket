// Presentation: 검색 — 펫·챌린지·Founding Pets (시안 03, 구 발견 탭 내용)
//
// 홈 돋보기 모달에 마운트된다. 그린 검색바 · 추천 검색어(코랄 칩) · 필터(전체/챌린지/펫) ·
// 결과(챌린지 카드 · Founding · 펫 행). testID(discover-search-input·discover-founding·
// challenge-join-*)는 그대로다 — E2E(흐름 08)가 같은 매처로 동작한다.
import { useState } from 'react';
import { Alert, FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { discoverService } from '../services/discover-service';
import { challengeService } from '@/features/challenges/services/challenge-service';
import { ChallengeCard } from '@/features/challenges/components/ChallengeCard';
import { useActivePet } from '@/features/pets/active-pet-context';
import { PetPublicProfileModal } from '@/features/pets/components/PetPublicProfileModal';
import { petService } from '@/features/pets/services/pet-service';
import type { PetPublicProfile } from '@/features/pets/services/pet-service';
import { Chip, ScreenHeader } from '@/components/ui';
import { IcClose, IcPaw, SearchIcon } from '@/components/icons';
import { colors, fonts, radius, shadow } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;
const SUGGESTIONS = ['산책', '강아지', '고양이', '챌린지'];
type Filter = 'all' | 'challenge' | 'pet';

export function PetChallengeSection({ onClose }: { onClose?: () => void } = {}) {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [profilePet, setProfilePet] = useState<string | null>(null);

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
      const result = await discoverService.listRecommended((myPetsQuery.data ?? []).map((p) => p.id));
      return result.ok ? result.value : [];
    },
  });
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
    Alert.alert('참가 완료!', '홈의 + 버튼으로 챌린지 인증 게시물을 올려보세요.');
  };

  const searching = query.trim().length >= 2;
  const q = query.trim().toLowerCase();
  const challenges = (challengesQuery.data ?? []).filter(
    (c) => !searching || c.title.toLowerCase().includes(q),
  );
  const pets = searching ? (searchQuery.data ?? []) : (recommendedQuery.data ?? []);
  const showChallenges = filter !== 'pet';
  const showPets = filter !== 'challenge';

  return (
    <>
      {onClose && <ScreenHeader title="검색" onBack={onClose} backTestID="home-search-close" />}
      <FlatList
        data={showPets ? pets : []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <>
            <View style={styles.search}>
              <SearchIcon width={20} height={20} color="#ffffff" />
              <TextInput
                style={styles.searchInput}
                placeholder="펫 이름, @handle, 챌린지 검색"
                placeholderTextColor="rgba(255,255,255,0.7)"
                autoCapitalize="none"
                value={query}
                onChangeText={setQuery}
                testID="discover-search-input"
                accessibilityLabel="펫 검색"
              />
              {query.length > 0 && (
                <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="검색어 지우기" hitSlop={8}>
                  <IcClose width={18} height={18} color="#ffffff" />
                </Pressable>
              )}
            </View>

            <Text style={styles.sectionTitle}>추천 검색어</Text>
            <View style={styles.chips}>
              {SUGGESTIONS.map((s) => (
                <Chip key={s} label={s} onPress={() => setQuery(s)} />
              ))}
            </View>
            <View style={styles.chips}>
              {(
                [
                  ['all', '전체'],
                  ['challenge', '챌린지'],
                  ['pet', '펫'],
                ] as const
              ).map(([key, label]) => (
                <Chip key={key} label={label} tone="green" selected={filter === key} onPress={() => setFilter(key)} />
              ))}
            </View>

            {showChallenges && (
              <>
                {challenges.length === 0 ? (
                  <Text style={styles.emptyText}>
                    {searching ? '일치하는 챌린지가 없어요.' : '진행 중인 챌린지가 없어요. 곧 열려요!'}
                  </Text>
                ) : (
                  challenges.map((c) => (
                    <View key={c.id} style={styles.challengeItem}>
                      <ChallengeCard
                        challenge={c}
                        joined={participationsQuery.data?.has(c.id) ?? false}
                        onJoin={() => void joinChallenge(c.id, c.slug)}
                      />
                    </View>
                  ))
                )}
              </>
            )}

            {showPets && !searching && (foundingQuery.data ?? []).length > 0 && (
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
                        <Image source={{ uri: MEDIA_BASE + item.avatar_path }} style={styles.foundingAvatar} />
                      ) : (
                        <View style={[styles.foundingAvatar, styles.petAvatarFallback]}>
                          <IcPaw width={22} height={22} color={colors.coral} />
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
            {showPets && <Text style={styles.sectionTitle}>{searching ? '검색 결과' : '새 친구를 만나보세요'}</Text>}
          </>
        }
        renderItem={({ item }) => <PetListRow pet={item} onPress={() => setProfilePet(item.id)} />}
        ListEmptyComponent={
          showPets ? (
            <Text style={styles.emptyText}>{searching ? '검색 결과가 없어요.' : '아직 추천할 친구가 없어요.'}</Text>
          ) : null
        }
      />
      <PetPublicProfileModal petId={profilePet} onClose={() => setProfilePet(null)} />
    </>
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
          <IcPaw width={22} height={22} color={colors.coral} />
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
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginTop: 4,
  },
  searchInput: { flex: 1, fontSize: 16, fontFamily: fonts.medium, color: '#ffffff' },
  sectionTitle: { fontSize: 18, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 20, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  challengeItem: { marginBottom: 12 },
  foundingSub: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: -6, marginBottom: 10 },
  foundingRow: { gap: 14, paddingBottom: 4 },
  foundingChip: { alignItems: 'center', width: 64 },
  foundingAvatar: { width: 56, height: 56, borderRadius: 20 },
  foundingName: { fontSize: 11, fontFamily: fonts.medium, color: colors.textPrimary, marginTop: 4, maxWidth: 64 },
  petRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginBottom: 10,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  petAvatar: { width: 48, height: 48, borderRadius: 16 },
  petAvatarFallback: { backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
  petName: { fontSize: 16, fontFamily: fonts.bold, color: colors.textPrimary },
  petMeta: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  petFollowers: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  emptyText: { paddingVertical: 16, fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },
});
