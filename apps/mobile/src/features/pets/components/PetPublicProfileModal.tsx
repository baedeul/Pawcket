// Presentation: 타인 펫 공개 프로필 모달 — 팔로우/언팔로우·신고의 진입점 (Design v2.0 §5.1)
// 공개 뷰(pet_public_profiles)만 읽는다 — 돌봄 필드는 애초에 조회 경로에 없다.
import { useState } from 'react';
import { Alert, Button, FlatList, Image, Modal, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { petService } from '../services/pet-service';
import { useActivePet } from '../active-pet-context';
import { followService } from '@/features/follow/services/follow-service';
import { xpService } from '@/features/xp/services/xp-service';
import { feedService, type Post } from '@/features/feed/services/feed-service';
import { ReportSheet } from '@/features/feed/components/ReportSheet';
import { Center } from '@/components/Center';
import { Screen } from '@/components/Screen';
import { colors, fonts } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;
const GRID_COLUMNS = 3;

interface Props {
  petId: string | null; // null이면 닫힘
  onClose: () => void;
}

export function PetPublicProfileModal({ petId, onClose }: Props) {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  const [reporting, setReporting] = useState(false);

  const profileQuery = useQuery({
    queryKey: ['pet-public-profile', petId],
    enabled: petId != null,
    queryFn: async () => {
      const result = await petService.getPublicProfile(petId!);
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
  });

  const followingQuery = useQuery({
    queryKey: ['is-following', activePetId, petId],
    enabled: petId != null && activePetId != null && petId !== activePetId,
    queryFn: async () => {
      const result = await followService.isFollowing(activePetId!, petId!);
      return result.ok ? result.value : false;
    },
  });

  const postsQuery = useQuery({
    queryKey: ['pet-posts', petId],
    enabled: petId != null,
    queryFn: async () => {
      const result = await feedService.listPetPosts(petId!);
      return result.ok ? result.value : [];
    },
  });

  const profile = profileQuery.data;
  const isSelf = petId != null && petId === activePetId;

  const toggleFollow = async () => {
    if (!petId) return;
    if (!activePetId) {
      Alert.alert('반려동물을 먼저 등록해 주세요', '팔로우는 내 펫 명의로 이뤄져요.');
      return;
    }
    const result = followingQuery.data
      ? await followService.unfollow(activePetId, petId)
      : await followService.follow(activePetId, petId);
    if (!result.ok) {
      Alert.alert('실패', result.error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['is-following', activePetId, petId] });
    queryClient.invalidateQueries({ queryKey: ['pet-public-profile', petId] });
    queryClient.invalidateQueries({ queryKey: ['pets'] }); // 내 펫 following_count 갱신
    // 친구(맞팔) 배지 판정 — 멱등, 실패 무해 (0016 claim_badges)
    void xpService.claimBadges(activePetId).then((badges) => {
      if (badges.ok && badges.value.some((code) => code.startsWith('friends_'))) {
        Alert.alert('🏅 친구 배지 획득!', '프로필에서 확인해 보세요.');
        queryClient.invalidateQueries({ queryKey: ['pet-badges', activePetId] });
      }
    });
  };

  return (
    <Modal visible={petId != null} animationType="slide" onRequestClose={onClose}>
      <Screen withBottom style={styles.container}>
        {profileQuery.isLoading || !profile ? (
          <Center text={profileQuery.isLoading ? '불러오는 중…' : '프로필을 찾을 수 없어요'} />
        ) : (
          <FlatList
            data={postsQuery.data ?? []}
            keyExtractor={(p) => p.id}
            numColumns={GRID_COLUMNS}
            ListHeaderComponent={
              <View style={styles.header}>
                <View style={styles.identityRow}>
                  {profile.avatar_path ? (
                    <Image
                      source={{ uri: MEDIA_BASE + profile.avatar_path }}
                      style={styles.avatar}
                    />
                  ) : (
                    <View style={[styles.avatar, styles.avatarFallback]}>
                      <Text style={styles.avatarFace}>•ᴥ•</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.petName} testID="public-profile-name">
                      {profile.name} {profile.status === 'memorial' ? '🕊' : ''}
                      {profile.is_official ? ' ✔' : ''}
                    </Text>
                    <Text style={styles.petHandle}>@{profile.handle}</Text>
                    <Text style={styles.petMeta}>
                      {profile.species === 'dog' ? '강아지' : '고양이'}
                      {profile.breed ? ` · ${profile.breed}` : ''}
                    </Text>
                  </View>
                </View>
                {profile.bio != null && profile.bio !== '' && (
                  <Text style={styles.bio}>{profile.bio}</Text>
                )}
                <View style={styles.countRow}>
                  <Text style={styles.countText}>팔로워 {profile.follower_count}</Text>
                  <Text style={styles.countText}>팔로잉 {profile.following_count}</Text>
                </View>
                {!isSelf && (
                  <>
                    <Button
                      testID="public-profile-follow"
                      title={followingQuery.data ? '팔로잉 ✓' : '팔로우'}
                      onPress={() => void toggleFollow()}
                    />
                    <Button
                      testID="public-profile-report"
                      title="이 프로필 신고"
                      color="#c0392b"
                      onPress={() => setReporting(true)}
                    />
                  </>
                )}
              </View>
            }
            renderItem={({ item }) => <GridCell post={item} />}
            ListEmptyComponent={
              <Text style={styles.emptyPosts}>아직 게시물이 없어요.</Text>
            }
          />
        )}
        <Button testID="public-profile-close" title="닫기" onPress={onClose} />
        {/* 펫 프로필 신고 — 사칭·프로필 자체의 금지 콘텐츠 (PRD v2.0 §17.1, 0015 target 'pet') */}
        <ReportSheet
          visible={reporting}
          onClose={() => setReporting(false)}
          onSelect={(reason) => {
            setReporting(false);
            if (!petId) return;
            void feedService.report('pet', petId, reason).then((result) => {
              Alert.alert(
                result.ok ? '신고가 접수됐어요' : '신고 실패',
                result.ok ? undefined : result.error.message,
              );
            });
          }}
        />
      </Screen>
    </Modal>
  );
}

function GridCell({ post }: { post: Post }) {
  const media = post.post_media[0];
  return (
    <View style={styles.gridCell}>
      {media ? (
        <Image source={{ uri: MEDIA_BASE + media.storage_path }} style={styles.gridImage} />
      ) : (
        <View style={styles.gridTextCell}>
          <Text style={styles.gridText} numberOfLines={4}>
            {post.body}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { padding: 16, gap: 12 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 64, height: 64, borderRadius: 22 },
  avatarFallback: {
    backgroundColor: colors.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFace: { color: colors.creamOverlay, fontSize: 18 },
  petName: { fontSize: 18, fontFamily: fonts.bold, color: colors.textPrimary },
  petHandle: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },
  petMeta: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  bio: { fontSize: 14, fontFamily: fonts.regular, color: colors.textPrimary },
  countRow: { flexDirection: 'row', gap: 16 },
  countText: { fontSize: 13, fontFamily: fonts.medium, color: colors.textSecondary },
  gridCell: { flex: 1 / GRID_COLUMNS, aspectRatio: 1, padding: 1 },
  gridImage: { width: '100%', height: '100%', backgroundColor: colors.checkIdle },
  gridTextCell: {
    flex: 1,
    padding: 6,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.cardBorder,
  },
  gridText: { fontSize: 11, fontFamily: fonts.regular, color: colors.textSecondary },
  emptyPosts: {
    padding: 24,
    textAlign: 'center',
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
});
