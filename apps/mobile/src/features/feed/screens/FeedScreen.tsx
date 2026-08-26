// Presentation: 홈 탭 — 단일 피드 (PRD v2.0 §7.1, 2026-08-22 리디자인)
//
// 피드는 하나다: 팔로잉(시간순)이 먼저, 스크롤을 이어가면 추천(For You 점수순)이 따라온다.
// 시안: 돋보기(왼쪽)·인사말 "안녕, {펫}!"·챌린지 카드·게시물 카드·코랄 + FAB → 소스 선택
// 시트 → 편집 화면 → 등록 완료. 우상단은 전역 펫 스위처 자리.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';

import { feedService, PAGE_SIZE, type Post } from '../services/feed-service';
import { CommentsModal } from '../components/CommentsModal';
import { EditPostModal } from '../components/EditPostModal';
import { PostCard } from '../components/PostCard';
import { ShareSheet } from '../components/ShareSheet';
import { MediaSourceSheet } from '../compose/MediaSourceSheet';
import { PostEditorScreen, type ComposeInitial, type PostedInfo } from '../compose/PostEditorScreen';
import { PublishSuccessScreen } from '../compose/PublishSuccessScreen';
import { PetChallengeSection } from '@/features/discover/components/PetChallengeSection';
import { ReportSheet } from '../components/ReportSheet';
import { Screen } from '@/components/Screen';
import { IcPlus, SearchIcon } from '@/components/icons';
import { useAuthUserId } from '@/services/use-auth-user-id';
import { useActivePet } from '@/features/pets/active-pet-context';
import { PetPublicProfileModal } from '@/features/pets/components/PetPublicProfileModal';
import { petService } from '@/features/pets/services/pet-service';
import { challengeService } from '@/features/challenges/services/challenge-service';
import { ChallengeCard } from '@/features/challenges/components/ChallengeCard';
import { ChallengeDetailModal } from '@/features/challenges/components/ChallengeDetailModal';
import { ChallengeListScreen } from '@/features/challenges/components/ChallengeListScreen';
import { SwipeBack } from '@/components/SwipeBack';
import type { Challenge } from '@/features/challenges/services/challenge-service';
import { ShortUploadSheet } from '@/features/shorts/components/ShortUploadSheet';
import { pickPhoto } from '@/lib/pick-photo';
import { type ReportReason } from '@/domain/report-tiers';
import { track } from '@/services/analytics';
import { nextFeedPageParam, type FeedPageParam } from '@/domain/feed-paging';
import { ensureHydrated, markSeen, seenIdsForServer } from '@/lib/seen-store';
import { colors, fonts, radius, shadow } from '@/theme';


// 리사이클 복제본 — listKey로 FlatList 키 충돌을 피하고, recycled로 디바이더 위치를 잡는다
type FeedItem = Post & { listKey?: string; recycled?: boolean };

export function FeedScreen() {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  const authUid = useAuthUserId();
  const insets = useSafeAreaInsets();
  const [commentsPost, setCommentsPost] = useState<Post | null>(null);
  const [detailChallenge, setDetailChallenge] = useState<Challenge | null>(null);
  const [allChallenges, setAllChallenges] = useState(false);
  const [reportPost, setReportPost] = useState<Post | null>(null);
  const [sharePost, setSharePost] = useState<Post | null>(null);
  const [profilePet, setProfilePet] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [editPost, setEditPost] = useState<Post | null>(null);
  // 작성 플로우: FAB → 소스 시트 → 편집 → 완료
  const [sourceOpen, setSourceOpen] = useState(false);
  const [compose, setCompose] = useState<ComposeInitial | null>(null);
  const [posted, setPosted] = useState<PostedInfo | null>(null);
  const [pendingVideo, setPendingVideo] = useState<string | null>(null);

  const petsQuery = useQuery({
    queryKey: ['pets'],
    queryFn: async () => {
      const result = await petService.listMyPets();
      return result.ok ? result.value : [];
    },
  });
  const activePetName = petsQuery.data?.find((p) => p.id === activePetId)?.name ?? null;

  // 시청 강등용 seen 스냅샷 — For You offset 0 최초 fetch에서 한 번만 캡처해 동결한다.
  // 중간에 바뀌면 서버 정렬이 흔들려 offset 페이지가 밀리고(중복·누락), 좋아요의
  // invalidateQueries가 전 페이지를 다시 돌 때 offset 0에서 재캡처하면 화면에 떠 있는
  // 리사이클 바퀴가 통째로 재정렬된다(시뮬레이터 실측). null일 때만 캡처하고,
  // pullRefresh와 펫 전환에서만 null로 되돌린다.
  const seenSnapshotRef = useRef<string[] | null>(null);
  useEffect(() => {
    seenSnapshotRef.current = null;
  }, [activePetId]);

  // 시청 마킹 — 60% 노출 + 800ms 체류(플링 통과 필터). 처음 본 것만 post_viewed 발화.
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: { item?: unknown }[] }) => {
      const ids = viewableItems
        .map((v) => (v.item as FeedItem | undefined)?.id)
        .filter((id): id is string => id != null);
      for (const id of markSeen(ids)) track('post_viewed', { post_id: id });
    },
  );

  const feedQuery = useInfiniteQuery({
    queryKey: ['feed', activePetId],
    initialPageParam: { phase: 'following' } as FeedPageParam,
    queryFn: async ({ pageParam }): Promise<FeedItem[]> => {
      if (pageParam.phase === 'following') {
        const result = await feedService.listFollowing(activePetId, pageParam.before);
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      }
      if (pageParam.phase === 'foryou' && pageParam.offset === 0 && seenSnapshotRef.current === null) {
        await ensureHydrated();
        seenSnapshotRef.current = seenIdsForServer();
      }
      const result = await feedService.listForYou(
        activePetId,
        pageParam.offset,
        seenSnapshotRef.current ?? [],
      );
      if (!result.ok) throw new Error(result.error.message);
      if (pageParam.phase === 'recycle') {
        // 같은 코퍼스를 다시 도는 바퀴 — 키만 바꿔 FlatList 충돌을 피한다
        return result.value.map((p) => ({
          ...p,
          listKey: `${p.id}:r${pageParam.cycle}`,
          recycled: true,
        }));
      }
      return result.value;
    },
    getNextPageParam: (lastPage, allPages, lastParam): FeedPageParam | undefined => {
      const uniqueFetchedCount = new Set(
        allPages.flat().filter((p) => !p.recycled).map((p) => p.id),
      ).size;
      return nextFeedPageParam({
        lastParam,
        lastPageCount: lastPage.length,
        lastPageLastCreatedAt: lastPage[lastPage.length - 1]?.created_at ?? null,
        uniqueFetchedCount,
        pageSize: PAGE_SIZE,
      });
    },
  });
  const posts: FeedItem[] = (() => {
    // fresh 단계는 id로 dedupe(오프셋 밀림 중복 흡수), 리사이클 복제본은 listKey로 살아남는다
    const dedupe = new Set<string>();
    return (feedQuery.data?.pages.flat() ?? []).filter((p) => {
      const key = p.listKey ?? p.id;
      return dedupe.has(key) ? false : (dedupe.add(key), true);
    });
  })();
  const firstRecycledIndex = posts.findIndex((p) => p.recycled);

  const likesQuery = useQuery({
    queryKey: ['my-likes', [...new Set(posts.map((p) => p.id))].join(',')],
    enabled: posts.length > 0,
    queryFn: async () => {
      const result = await feedService.listMyLikes([...new Set(posts.map((p) => p.id))]);
      return result.ok ? result.value : new Set<string>();
    },
  });
  const savesQuery = useQuery({
    queryKey: ['my-saves', [...new Set(posts.map((p) => p.id))].join(',')],
    enabled: posts.length > 0,
    queryFn: async () => {
      const result = await feedService.listMySaves([...new Set(posts.map((p) => p.id))]);
      return result.ok ? result.value : new Set<string>();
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

  const requirePet = (): string | null => {
    if (!activePetId) {
      Alert.alert('반려동물을 먼저 등록해 주세요', '프로필 탭에서 등록하면 활동할 수 있어요.');
      return null;
    }
    return activePetId;
  };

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
    Alert.alert('참가 완료!', '+ 버튼으로 글을 쓸 때 "챌린지 연결"로 인증해 보세요.');
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['feed'] });
    queryClient.invalidateQueries({ queryKey: ['my-likes'] });
    queryClient.invalidateQueries({ queryKey: ['my-saves'] });
  };
  const pullRefresh = () => {
    seenSnapshotRef.current = null; // 다음 offset 0 fetch가 최신 seen으로 재캡처
    void queryClient.resetQueries({ queryKey: ['feed'] });
    queryClient.invalidateQueries({ queryKey: ['my-likes'] });
    queryClient.invalidateQueries({ queryKey: ['my-saves'] });
  };

  // 소스 시트 → 사진 고르고 편집으로 / 영상은 숏폼으로 바로 업로드 / 글만
  const startWithPhoto = async () => {
    setSourceOpen(false);
    const uri = await pickPhoto();
    if (uri) setCompose({ kind: 'photo', photoUri: uri });
  };
  const startWithVideo = async () => {
    setSourceOpen(false);
    const petId = requirePet();
    if (!petId) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], videoMaxDuration: 60, quality: 1 });
    if (result.canceled || !result.assets[0]) return;
    setPendingVideo(result.assets[0].uri);
  };

  return (
    <Screen>
      <FlatList
        style={styles.list}
        data={posts}
        keyExtractor={(p) => p.listKey ?? p.id}
        refreshing={feedQuery.isRefetching}
        onRefresh={pullRefresh}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (feedQuery.hasNextPage && !feedQuery.isFetchingNextPage) void feedQuery.fetchNextPage();
        }}
        onViewableItemsChanged={onViewableItemsChanged.current}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60, minimumViewTime: 800 }}
        ListFooterComponent={
          feedQuery.isFetchingNextPage ? <ActivityIndicator style={styles.footerSpinner} color={colors.primary} /> : null
        }
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <>
            <View style={styles.headerRow}>
              <Pressable
                testID="home-search"
                accessibilityRole="button"
                accessibilityLabel="펫·챌린지 검색"
                style={styles.searchButton}
                onPress={() => setSearchOpen(true)}
              >
                <SearchIcon width={22} height={22} color={colors.textPrimary} />
              </Pressable>
            </View>
            <Text style={styles.greeting} testID="home-greeting">
              {activePetName ? `안녕, ${activePetName}!` : '안녕하세요!'}
            </Text>
            {(challengesQuery.data ?? []).length > 0 && (
              <View style={styles.sectionRow}>
                <Text style={styles.sectionLabel}>진행 중인 챌린지</Text>
                <Pressable
                  onPress={() => setAllChallenges(true)}
                  testID="home-challenges-all"
                  accessibilityRole="button"
                  accessibilityLabel="챌린지 모두 보기"
                  hitSlop={8}
                >
                  <Text style={styles.seeAll}>모두 보기 ›</Text>
                </Pressable>
              </View>
            )}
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
                    onPress={() => setDetailChallenge(c)}
                    compact
                  />
                ))}
              </ScrollView>
            )}
          </>
        }
        renderItem={({ item, index }) => (
          <>
            {item.recycled && index === firstRecycledIndex && (
              <View style={styles.recycleDivider} testID="feed-recycle-divider">
                <View style={styles.recycleLine} />
                <Text style={styles.recycleText}>이미 본 게시물을 다시 보여드려요</Text>
                <View style={styles.recycleLine} />
              </View>
            )}
          <PostCard
            post={item}
            liked={likesQuery.data?.has(item.id) ?? false}
            saved={savesQuery.data?.has(item.id) ?? false}
            onLike={() => {
              const petId = requirePet();
              if (petId) void toggleLike(item.id, petId, refresh);
            }}
            onComments={() => setCommentsPost(item)}
            onPressBody={() => setCommentsPost(item)}
            onReport={() => setReportPost(item)}
            onShare={() => setSharePost(item)}
            onSave={() => void feedService.toggleSave(item.id).then(refresh)}
            onAuthorPress={() => item.author_pet_id && setProfilePet(item.author_pet_id)}
            onChanged={refresh}
            isOwn={authUid != null && item.actor_user_id === authUid}
            onDelete={() => void deletePost(item.id, queryClient)}
            onEdit={() => setEditPost(item)}
          />
          </>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              아직 볼 게시물이 없어요.{'\n'}+ 버튼으로 첫 순간을 올려보세요!
            </Text>
          </View>
        }
      />

      {/* 코랄 + FAB — 작성 진입점 */}
      <Pressable
        style={styles.fab}
        onPress={() => setSourceOpen(true)}
        testID="compose-fab"
        accessibilityRole="button"
        accessibilityLabel="새 게시물"
      >
        <IcPlus width={30} height={30} color="#ffffff" />
      </Pressable>

      <MediaSourceSheet
        visible={sourceOpen}
        onClose={() => setSourceOpen(false)}
        onPickPhoto={() => void startWithPhoto()}
        onPickVideo={() => void startWithVideo()}
        onTextOnly={() => {
          setSourceOpen(false);
          setCompose({ kind: 'photo' });
        }}
      />
      <ShortUploadSheet
        uri={pendingVideo}
        onClose={() => setPendingVideo(null)}
        onUploaded={() => {
          setPendingVideo(null);
          Alert.alert('업로드 완료!', '숏폼 탭에서 볼 수 있어요.');
          queryClient.invalidateQueries({ queryKey: ['shorts'] });
          queryClient.invalidateQueries({ queryKey: ['pet-posts'] });
        }}
      />
      <PostEditorScreen
        initial={compose}
        onClose={() => setCompose(null)}
        onPosted={(info) => {
          setCompose(null);
          refresh();
          queryClient.invalidateQueries({ queryKey: ['pet-posts'] });
          setPosted(info);
        }}
      />
      <PublishSuccessScreen
        visible={posted != null}
        petName={activePetName}
        challengeTitle={posted?.challengeTitle ?? null}
        isProof={posted?.kind === 'routine_proof'}
        onHome={() => setPosted(null)}
        onViewPost={() => setPosted(null)}
      />

      <Modal visible={searchOpen} animationType="slide" onRequestClose={() => setSearchOpen(false)}>
        <SwipeBack onBack={() => setSearchOpen(false)}>
          <View style={[styles.searchModal, { paddingTop: insets.top + 12 }]}>
            {searchOpen && <PetChallengeSection onClose={() => setSearchOpen(false)} />}
          </View>
        </SwipeBack>
      </Modal>
      <ChallengeListScreen
        visible={allChallenges}
        challenges={challengesQuery.data ?? []}
        joinedIds={participationsQuery.data ?? new Set<string>()}
        onJoin={(c) => void joinChallenge(c.id)}
        onOpen={(c) => setDetailChallenge(c)}
        onClose={() => setAllChallenges(false)}
      >
        {/* 목록이 떠 있을 때는 상세를 목록 Modal 안에 중첩한다 — 형제 Modal은 안 뜬다(iOS) */}
        {allChallenges && (
          <ChallengeDetailModal
            challenge={detailChallenge}
            joined={detailChallenge ? (participationsQuery.data?.has(detailChallenge.id) ?? false) : false}
            onJoin={(c) => void joinChallenge(c.id)}
            onClose={() => setDetailChallenge(null)}
            onCheckIn={(c, mode) => {
              setDetailChallenge(null);
              if (mode === 'photo') {
                void pickPhoto().then((uri) => setCompose({ kind: 'photo', photoUri: uri ?? null, challengeId: c.id }));
              } else {
                setCompose({ kind: 'photo', challengeId: c.id });
              }
            }}
          />
        )}
      </ChallengeListScreen>
      <EditPostModal
        post={editPost}
        onClose={() => setEditPost(null)}
        onSaved={() => {
          setEditPost(null);
          refresh();
          queryClient.invalidateQueries({ queryKey: ['pet-posts'] });
        }}
      />
      <ShareSheet
        post={sharePost}
        saved={sharePost ? (savesQuery.data?.has(sharePost.id) ?? false) : false}
        onClose={() => setSharePost(null)}
        onReport={() => {
          const target = sharePost;
          setSharePost(null);
          if (target) setReportPost(target);
        }}
        onSaveToggle={() => {
          const target = sharePost;
          if (target) void feedService.toggleSave(target.id).then(refresh);
        }}
      />
      <CommentsModal postId={commentsPost?.id ?? null} post={commentsPost} onClose={() => setCommentsPost(null)} onChanged={refresh} />
      {!allChallenges && (
        <ChallengeDetailModal
          challenge={detailChallenge}
          joined={detailChallenge ? (participationsQuery.data?.has(detailChallenge.id) ?? false) : false}
          onJoin={(c) => void joinChallenge(c.id)}
          onClose={() => setDetailChallenge(null)}
          onCheckIn={(c, mode) => {
            setDetailChallenge(null);
            if (mode === 'photo') {
              void pickPhoto().then((uri) => setCompose({ kind: 'photo', photoUri: uri ?? null, challengeId: c.id }));
            } else {
              setCompose({ kind: 'photo', challengeId: c.id });
            }
          }}
        />
      )}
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

async function deletePost(postId: string, queryClient: ReturnType<typeof useQueryClient>) {
  const result = await feedService.deletePost(postId);
  if (!result.ok) {
    Alert.alert('삭제하지 못했어요', result.error.message);
    return;
  }
  queryClient.invalidateQueries({ queryKey: ['feed'] });
  queryClient.invalidateQueries({ queryKey: ['pet-posts'] });
  queryClient.invalidateQueries({ queryKey: ['shorts'] });
}

async function submitReport(post: Post, reason: ReportReason, onChanged: () => void) {
  const result = await feedService.report('post', post.id, reason);
  Alert.alert(result.ok ? '신고가 접수됐어요' : '신고 실패', result.ok ? undefined : result.error.message);
  onChanged();
}

async function blockAuthor(actorUserId: string, onChanged: () => void) {
  await feedService.blockUser(actorUserId);
  onChanged();
}

const styles = StyleSheet.create({
  // 리사이클 경계 — "여기부터 다시 보는 게시물" (0036 무한 피드)
  recycleDivider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 14, paddingHorizontal: 4 },
  recycleLine: { flex: 1, height: 1, backgroundColor: colors.cardBorder },
  recycleText: { fontSize: 12, fontFamily: fonts.medium, color: colors.textSecondary },
  footerSpinner: { marginVertical: 16 },
  list: { backgroundColor: 'transparent' },
  listContent: { paddingBottom: 120 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
    marginRight: 64, // 우상단 전역 펫 스위처 자리
  },
  searchButton: { width: 40, height: 40, alignItems: 'flex-start', justifyContent: 'center' },
  greeting: {
    fontSize: 30,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    paddingHorizontal: 20,
    marginTop: 6,
    marginBottom: 14,
  },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 10 },
  sectionLabel: { fontSize: 16, fontFamily: fonts.bold, color: colors.textPrimary },
  seeAll: { fontSize: 13, fontFamily: fonts.medium, color: colors.primary },
  challengeCarousel: { marginBottom: 16 },
  challengeCarouselContent: { paddingHorizontal: 16 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.coral,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.float,
  },
  searchModal: { flex: 1, backgroundColor: colors.bg },
  empty: { padding: 48, alignItems: 'center' },
  emptyText: { color: colors.textSecondary, fontFamily: fonts.regular, textAlign: 'center', lineHeight: 22 },
});
void radius;
