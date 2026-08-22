// Presentation: 펫 검색·챌린지·Founding Pets (구 발견 탭 내용)
//
// 2026-08-19 발견 탭이 "주변 길동물 지도" 하나가 되면서 여기로 빠져나왔고,
// 지금은 **홈 탭의 '펫·챌린지' 세그먼트**에 마운트돼 있다(FeedScreen).
// 자체 쿼리·모달까지 가진 자립 컴포넌트라 자리를 또 옮겨도 마운트만 바꾸면 된다.
//
// testID(discover-search-input·discover-founding)는 발견 탭 시절 그대로다 —
// E2E(흐름 08)가 같은 매처로 계속 동작한다.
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
import { ScreenHeader } from '@/components/ui';
import { colors, fonts, radius } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

export function PetChallengeSection({ onClose }: { onClose?: () => void } = {}) {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  const [query, setQuery] = useState('');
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
      const result = await discoverService.listRecommended(
        (myPetsQuery.data ?? []).map((p) => p.id),
      );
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
    Alert.alert('참가 완료!', '홈에서 챌린지 태그로 인증 게시물을 올려보세요.');
  };

  const searching = query.trim().length >= 2;
  const listData = searching ? (searchQuery.data ?? []) : (recommendedQuery.data ?? []);

  return (
    <>
      {onClose && <ScreenHeader title="검색" onBack={onClose} backTestID="home-search-close" />}
      <FlatList
        data={listData}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            <TextInput
              style={styles.search}
              placeholder="펫 이름이나 @handle로 검색"
              autoCapitalize="none"
              value={query}
              onChangeText={setQuery}
              testID="discover-search-input"
              accessibilityLabel="펫 검색"
            />
            {!searching && (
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
            {searching && <Text style={styles.sectionTitle}>검색 결과</Text>}
          </>
        }
        renderItem={({ item }) => <PetListRow pet={item} onPress={() => setProfilePet(item.id)} />}
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            {searching ? '검색 결과가 없어요.' : '아직 추천할 친구가 없어요.'}
          </Text>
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
