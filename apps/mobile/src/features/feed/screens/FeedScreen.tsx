// Presentation: 홈 탭 — For You(기본)/팔로잉 세그먼트 + 챌린지 캐러셀 (PRD v2.0 §7.1)
// 작성·좋아요·댓글의 주체는 활성 펫. 무한 스크롤은 created_at keyset 커서 (Act-1 연결).
import { useState } from 'react';
import {
  Alert,
  Button,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';

import { feedService, PAGE_SIZE, type Post } from '../services/feed-service';
import { petService } from '@/features/pets/services/pet-service';
import { CommentsModal } from '../components/CommentsModal';
import { ReportSheet } from '../components/ReportSheet';
import { Screen } from '@/components/Screen';
import { useActivePet } from '@/features/pets/active-pet-context';
import { PetPublicProfileModal } from '@/features/pets/components/PetPublicProfileModal';
import { challengeService, type Challenge } from '@/features/challenges/services/challenge-service';
import { ChallengeCard } from '@/features/challenges/components/ChallengeCard';
import { type ReportReason } from '@/domain/report-tiers';
import { colors, fonts, radius } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

type FeedSegment = 'foryou' | 'following';

export function FeedScreen() {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  // For You 기본 — 팔로잉 0이어도 빈 화면을 만들지 않는다 (PRD v2.0 §7.1)
  const [segment, setSegment] = useState<FeedSegment>('foryou');
  const [commentsPost, setCommentsPost] = useState<string | null>(null);
  const [reportPost, setReportPost] = useState<Post | null>(null);
  const [profilePet, setProfilePet] = useState<string | null>(null);

  // 무한 스크롤 — For You는 오프셋(0023: 점수 정렬엔 created_at 커서가 성립 안 함),
  // 팔로잉은 시간순 keyset 커서 유지 (Design v2.0 §5.4)
  const feedQuery = useInfiniteQuery({
    queryKey: ['feed', segment, activePetId],
    initialPageParam: undefined as string | number | undefined,
    queryFn: async ({ pageParam }) => {
      const result =
        segment === 'foryou'
          ? await feedService.listForYou(activePetId, (pageParam as number) ?? 0)
          : await feedService.listFollowing(activePetId, pageParam as string | undefined);
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
    getNextPageParam: (lastPage, allPages) => {
      if (lastPage.length < PAGE_SIZE) return undefined;
      return segment === 'foryou'
        ? allPages.reduce((n, p) => n + p.length, 0)
        : lastPage[lastPage.length - 1]!.created_at;
    },
  });
  // 오프셋 페이징은 페이지 사이 새 글 유입 시 한 건이 중복될 수 있다 — id로 dedupe
  const posts = (() => {
    const seen = new Set<string>();
    return (feedQuery.data?.pages.flat() ?? []).filter((p) =>
      seen.has(p.id) ? false : (seen.add(p.id), true),
    );
  })();

  // 활성 펫 이름 — "○○(으)로 활동 중" 주체 표시 (Design v2.0 §5.2, 다두 오조작 방지)
  const petsQuery = useQuery({
    queryKey: ['pets'],
    queryFn: async () => {
      const result = await petService.listMyPets();
      return result.ok ? result.value : [];
    },
  });
  const activePetName = petsQuery.data?.find((p) => p.id === activePetId)?.name ?? null;

  const likesQuery = useQuery({
    queryKey: ['my-likes', posts.map((p) => p.id).join(',')],
    enabled: posts.length > 0,
    queryFn: async () => {
      const result = await feedService.listMyLikes(posts.map((p) => p.id));
      return result.ok ? result.value : new Set<string>();
    },
  });

  const savesQuery = useQuery({
    queryKey: ['my-saves', posts.map((p) => p.id).join(',')],
    enabled: posts.length > 0,
    queryFn: async () => {
      const result = await feedService.listMySaves(posts.map((p) => p.id));
      return result.ok ? result.value : new Set<string>();
    },
  });

  // 챌린지 캐러셀 — 발견·소셜 그래프 형성의 최소 단위 (PRD v2.0 §7.1)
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

  const joinChallenge = async (challengeId: string) => {
    const petId = requirePet();
    if (!petId) return;
    const result = await challengeService.join(challengeId, petId);
    if (!result.ok) {
      Alert.alert('참가 실패', result.error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['challenge-participations'] });
    queryClient.invalidateQueries({ queryKey: ['challenges-active'] });
    Alert.alert('참가 완료!', '아래 작성창에서 챌린지 태그로 인증해 보세요.');
  };

  const joinedChallenges = (challengesQuery.data ?? []).filter((c) =>
    participationsQuery.data?.has(c.id),
  );

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['feed'] });
    queryClient.invalidateQueries({ queryKey: ['my-likes'] });
    queryClient.invalidateQueries({ queryKey: ['my-saves'] });
  };

  /** 소셜 행동 전 공통 가드 — 펫 미등록 계정 (온보딩에서 건너뛴 경우) */
  const requirePet = (): string | null => {
    if (!activePetId) {
      Alert.alert('반려동물을 먼저 등록해 주세요', '프로필 탭에서 등록하면 활동할 수 있어요.');
      return null;
    }
    return activePetId;
  };

  return (
    <Screen>
      <FlatList
        style={styles.list}
        data={posts}
        keyExtractor={(p) => p.id}
        refreshing={feedQuery.isRefetching}
        onRefresh={refresh}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (feedQuery.hasNextPage && !feedQuery.isFetchingNextPage) {
            void feedQuery.fetchNextPage();
          }
        }}
        ListHeaderComponent={
          <>
            <View style={styles.segmentRow}>
              {(
                [
                  ['foryou', 'For You'],
                  ['following', '팔로잉'],
                ] as const
              ).map(([key, label]) => (
                <Pressable
                  key={key}
                  onPress={() => setSegment(key)}
                  testID={`home-segment-${key}`}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: segment === key }}
                  style={[styles.segmentChip, segment === key && styles.segmentChipActive]}
                >
                  <Text
                    style={[styles.segmentText, segment === key && styles.segmentTextActive]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
              {activePetName && (
                <Text style={styles.actingAs} testID="home-acting-as">
                  {activePetName}(으)로 활동 중
                </Text>
              )}
            </View>
            {(challengesQuery.data ?? []).length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.challengeCarousel}
                contentContainerStyle={styles.challengeCarouselContent}
              >
                {(challengesQuery.data ?? []).map((c) => (
                  <ChallengeCard
                    key={c.id}
                    challenge={c}
                    joined={participationsQuery.data?.has(c.id) ?? false}
                    onJoin={() => void joinChallenge(c.id)}
                    compact
                  />
                ))}
              </ScrollView>
            )}
            <Composer
              petId={activePetId}
              joinedChallenges={joinedChallenges}
              onRequirePet={requirePet}
              onPosted={refresh}
            />
          </>
        }
        renderItem={({ item }) => (
          <PostCard
            post={item}
            liked={likesQuery.data?.has(item.id) ?? false}
            saved={savesQuery.data?.has(item.id) ?? false}
            onLike={() => {
              const petId = requirePet();
              if (petId) void toggleLike(item.id, petId, refresh);
            }}
            onComments={() => setCommentsPost(item.id)}
            onReport={() => setReportPost(item)}
            onAuthorPress={() => item.author_pet_id && setProfilePet(item.author_pet_id)}
            onChanged={refresh}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {segment === 'following'
                ? '아직 팔로우한 친구가 없어요.\nFor You에서 새 친구를 찾아보세요!'
                : '아직 볼 게시물이 없어요.\n오늘의 순간을 첫 게시물로 올려보세요!'}
            </Text>
          </View>
        }
      />
      <CommentsModal
        postId={commentsPost}
        onClose={() => setCommentsPost(null)}
        onChanged={refresh}
      />
      <PetPublicProfileModal petId={profilePet} onClose={() => setProfilePet(null)} />
      <ReportSheet
        post={reportPost}
        onClose={() => setReportPost(null)}
        onSelect={(reason) => {
          const target = reportPost;
          setReportPost(null);
          if (target) void submitReport(target, reason, refresh);
        }}
        onBlockAuthor={() => {
          const target = reportPost;
          setReportPost(null);
          if (target?.actor_user_id) void blockAuthor(target.actor_user_id, refresh);
        }}
      />
    </Screen>
  );
}

async function toggleLike(postId: string, petId: string, onChanged: () => void) {
  await feedService.toggleLike(postId, petId);
  onChanged();
}

function Composer({
  petId,
  joinedChallenges,
  onRequirePet,
  onPosted,
}: {
  petId: string | null;
  joinedChallenges: Challenge[];
  onRequirePet: () => string | null;
  onPosted: () => void;
}) {
  const [body, setBody] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  const pickPhoto = async () => {
    // 사진 권한은 미디어 선택 시점에 요청 (PRD 8.4)
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
    });
    if (!result.canceled && result.assets[0]) setPhotoUri(result.assets[0].uri);
  };

  const submit = async () => {
    const activePet = onRequirePet();
    if (!activePet) return;
    if (!body.trim() && !photoUri) {
      Alert.alert('내용이나 사진을 추가해 주세요');
      return;
    }
    setPosting(true);
    const result = await feedService.createPost({
      body: body.trim() || null,
      petId: activePet,
      photo: photoUri ? { uri: photoUri } : null,
      challengeId,
    });
    setPosting(false);
    if (result.ok) {
      setBody('');
      setPhotoUri(null);
      setChallengeId(null);
      onPosted();
    } else {
      Alert.alert('게시 실패', result.error.message);
    }
  };

  return (
    <View style={styles.composer}>
      <TextInput
        style={styles.composerInput}
        placeholder={petId ? '오늘의 순간을 공유해 보세요' : '반려동물 등록 후 게시할 수 있어요'}
        value={body}
        onChangeText={setBody}
        multiline
        testID="composer-body-input"
        accessibilityLabel="게시물 내용"
      />
      {photoUri && <Image source={{ uri: photoUri }} style={styles.composerPreview} />}
      {joinedChallenges.length > 0 && (
        <View style={styles.challengeTagRow}>
          {joinedChallenges.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => setChallengeId((prev) => (prev === c.id ? null : c.id))}
              testID={`composer-challenge-${c.slug}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: challengeId === c.id }}
              style={[styles.challengeTag, challengeId === c.id && styles.challengeTagActive]}
            >
              <Text
                style={[
                  styles.challengeTagText,
                  challengeId === c.id && styles.challengeTagTextActive,
                ]}
              >
                🏆 {c.title}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={styles.composerActions}>
        <Button title={photoUri ? '사진 변경' : '사진 추가'} onPress={pickPhoto} />
        <Button title={posting ? '게시 중…' : '게시'} disabled={posting} onPress={submit} />
      </View>
    </View>
  );
}

function PostCard({
  post,
  liked,
  saved,
  onLike,
  onComments,
  onReport,
  onAuthorPress,
  onChanged,
}: {
  post: Post;
  liked: boolean;
  saved: boolean;
  onLike: () => void;
  onComments: () => void;
  onReport: () => void;
  onAuthorPress: () => void;
  onChanged: () => void;
}) {
  const media = post.post_media[0];
  return (
    <View style={styles.card}>
      <Pressable
        style={styles.authorRow}
        onPress={onAuthorPress}
        accessibilityRole="button"
        accessibilityLabel={post.author_pet ? `${post.author_pet.name} 프로필 보기` : undefined}
      >
        <Text style={styles.authorName}>
          {post.author_pet ? `${post.author_pet.name}` : '삭제된 프로필'}
        </Text>
        {post.author_pet && <Text style={styles.authorHandle}>@{post.author_pet.handle}</Text>}
      </Pressable>
      {post.challenge && (
        <Text style={styles.challengeLabel}>🏆 {post.challenge.title} 인증</Text>
      )}
      {media && (
        <Image
          source={{ uri: MEDIA_BASE + media.storage_path }}
          style={styles.image}
          resizeMode="cover"
        />
      )}
      {post.body != null && <Text style={styles.body}>{post.body}</Text>}
      <View style={styles.actions}>
        <Pressable style={styles.actionButton} onPress={onLike}>
          <Text style={[styles.actionText, liked && styles.actionLiked]}>
            {liked ? '♥' : '♡'} {post.like_count}
          </Text>
        </Pressable>
        <Pressable style={styles.actionButton} onPress={onComments}>
          <Text style={styles.actionText}>💬 {post.comment_count}</Text>
        </Pressable>
        <Pressable
          style={styles.actionButton}
          onPress={async () => {
            await feedService.toggleSave(post.id);
            onChanged();
          }}
        >
          <Text style={[styles.actionText, saved && styles.actionSaved]}>
            {saved ? '★ 저장됨' : '☆ 저장'}
          </Text>
        </Pressable>
        <Pressable style={styles.actionButton} onPress={() => void feedService.sharePost(post)}>
          <Text style={styles.actionText}>공유</Text>
        </Pressable>
        <Pressable
          style={styles.actionButton}
          onPress={onReport}
          testID="post-report"
          accessibilityRole="button"
          accessibilityLabel="이 게시물 신고"
        >
          <Text style={styles.actionText}>신고</Text>
        </Pressable>
      </View>
    </View>
  );
}

async function submitReport(post: Post, reason: ReportReason, onChanged: () => void) {
  const result = await feedService.report('post', post.id, reason);
  Alert.alert(
    result.ok ? '신고가 접수됐어요' : '신고 실패',
    result.ok ? undefined : result.error.message,
  );
  onChanged();
}

async function blockAuthor(actorUserId: string, onChanged: () => void) {
  await feedService.blockUser(actorUserId);
  onChanged();
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.bg },
  segmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  actingAs: {
    flex: 1,
    textAlign: 'right',
    fontSize: 11,
    fontFamily: fonts.regular,
    color: colors.textDisabled,
  },
  segmentChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
  },
  segmentChipActive: { borderColor: colors.primary, backgroundColor: colors.surfaceGreen },
  segmentText: { fontSize: 13, fontFamily: fonts.medium, color: colors.textSecondary },
  segmentTextActive: { color: colors.primaryDeep },
  challengeCarousel: { marginTop: 12 },
  challengeCarouselContent: { paddingHorizontal: 16 },
  challengeTagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  challengeTag: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.bg,
  },
  challengeTagActive: { borderColor: colors.primary, backgroundColor: colors.surfaceGreen },
  challengeTagText: { fontSize: 12, fontFamily: fonts.medium, color: colors.textSecondary },
  challengeTagTextActive: { color: colors.primaryDeep },
  challengeLabel: {
    fontSize: 12,
    fontFamily: fonts.medium,
    color: colors.primaryDeep,
    marginBottom: 6,
  },
  composer: {
    margin: 16,
    padding: 12,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    gap: 8,
  },
  composerInput: {
    minHeight: 44,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  composerPreview: { width: '100%', aspectRatio: 1, borderRadius: 12 },
  composerActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  card: {
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.cardBorder,
    backgroundColor: colors.bg,
  },
  authorRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 8 },
  authorName: { fontSize: 14, fontFamily: fonts.bold, color: colors.textPrimary },
  authorHandle: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  image: { width: '100%', aspectRatio: 1, borderRadius: 12, backgroundColor: colors.checkIdle },
  body: { fontSize: 15, fontFamily: fonts.regular, marginTop: 8, color: colors.textPrimary },
  actions: { flexDirection: 'row', gap: 16, marginTop: 8 },
  actionButton: { paddingVertical: 4 },
  actionText: { fontSize: 14, fontFamily: fonts.medium, color: colors.textSecondary },
  actionLiked: { color: colors.coral },
  actionSaved: { color: colors.primary },
  empty: { padding: 48, alignItems: 'center', backgroundColor: colors.bg },
  emptyText: {
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    textAlign: 'center',
    lineHeight: 22,
  },
});
