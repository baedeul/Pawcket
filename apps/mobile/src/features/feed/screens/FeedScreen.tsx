// Presentation: 홈 탭 — 단일 피드 (PRD v2.0 §7.1, 2026-08-21 개정)
//
// For You/팔로잉 세그먼트를 걷어냈다: 피드는 하나고, **팔로잉(시간순)이 먼저** 나온
// 뒤 스크롤을 이어가면 추천(For You 점수순)이 따라온다 — 탭을 고르게 하는 대신
// 우선순위로 해결한다(사용자 결정). 펫 검색·챌린지 탐색은 돋보기 아이콘 → 전체 화면
// 모달로 간소화. 작성창(Composer)은 오늘 탭으로 이주했다 — 홈은 보는 곳이다.
import { useState } from 'react';
import { Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { feedService, PAGE_SIZE, type Post } from '../services/feed-service';
import { CommentsModal } from '../components/CommentsModal';
import { EditPostModal } from '../components/EditPostModal';
import { PostCard } from '../components/PostCard';
import { PetChallengeSection } from '@/features/discover/components/PetChallengeSection';
import { ReportSheet } from '../components/ReportSheet';
import { Screen } from '@/components/Screen';
import { SearchIcon } from '@/components/icons';
import { useAuthUserId } from '@/services/use-auth-user-id';
import { useActivePet } from '@/features/pets/active-pet-context';
import { PetPublicProfileModal } from '@/features/pets/components/PetPublicProfileModal';
import { challengeService } from '@/features/challenges/services/challenge-service';
import { ChallengeCard } from '@/features/challenges/components/ChallengeCard';
import { type ReportReason } from '@/domain/report-tiers';
import { colors, fonts, radius } from '@/theme';

// 팔로잉이 바닥나면 같은 스크롤에서 추천으로 이어진다 — 페이지 파라미터가 어느
// 구간(phase)을 읽는 중인지 든다. 팔로잉은 created_at keyset, 추천은 오프셋(0023:
// 점수 정렬엔 created_at 커서가 성립하지 않는다).
type FeedPageParam =
  | { phase: 'following'; before?: string }
  | { phase: 'foryou'; offset: number };

export function FeedScreen() {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  const authUid = useAuthUserId(); // 소유자 메뉴(삭제) 판정용
  const [commentsPost, setCommentsPost] = useState<string | null>(null);
  const [reportPost, setReportPost] = useState<Post | null>(null);
  const [profilePet, setProfilePet] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [editPost, setEditPost] = useState<Post | null>(null);
  const insets = useSafeAreaInsets();

  const feedQuery = useInfiniteQuery({
    queryKey: ['feed', activePetId],
    initialPageParam: { phase: 'following' } as FeedPageParam,
    queryFn: async ({ pageParam }) => {
      const result =
        pageParam.phase === 'following'
          ? await feedService.listFollowing(activePetId, pageParam.before)
          : await feedService.listForYou(activePetId, pageParam.offset);
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
    getNextPageParam: (lastPage, _all, lastParam): FeedPageParam | undefined => {
      if (lastParam.phase === 'following') {
        if (lastPage.length === PAGE_SIZE) {
          return { phase: 'following', before: lastPage[lastPage.length - 1]!.created_at };
        }
        return { phase: 'foryou', offset: 0 }; // 팔로잉 소진 → 추천 구간으로 전환
      }
      if (lastPage.length < PAGE_SIZE) return undefined;
      // 오프셋은 추천 구간 페이지만 합산한다 — 팔로잉 페이지를 섞으면 건너뛴다
      return { phase: 'foryou', offset: lastParam.offset + lastPage.length };
    },
  });
  // 팔로잉 구간의 글이 추천 점수 상위에도 다시 나온다(featured·팔로우 부스트) — id로 dedupe.
  // 오프셋 페이징의 페이지 사이 새 글 중복도 같은 그물에 걸린다.
  const posts = (() => {
    const seen = new Set<string>();
    return (feedQuery.data?.pages.flat() ?? []).filter((p) =>
      seen.has(p.id) ? false : (seen.add(p.id), true),
    );
  })();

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
    Alert.alert('참가 완료!', '오늘 탭 작성창에서 챌린지 태그로 인증해 보세요.');
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['feed'] });
    queryClient.invalidateQueries({ queryKey: ['my-likes'] });
    queryClient.invalidateQueries({ queryKey: ['my-saves'] });
  };

  // 당겨서 새로고침은 reset — invalidate는 쌓인 pageParam을 전부 순서대로 재요청해
  // 오래 스크롤한 세션일수록 새로고침이 느려진다. 처음 한 페이지로 되돌린다.
  const pullRefresh = () => {
    void queryClient.resetQueries({ queryKey: ['feed'] });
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
        onRefresh={pullRefresh}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (feedQuery.hasNextPage && !feedQuery.isFetchingNextPage) {
            void feedQuery.fetchNextPage();
          }
        }}
        ListHeaderComponent={
          <>
            {/* 돋보기 = 펫 검색·챌린지 탐색 진입점. 우상단은 전역 펫 스위처 자리라 왼쪽에 둔다. */}
            <View style={styles.headerRow}>
              <Pressable
                testID="home-search"
                accessibilityRole="button"
                accessibilityLabel="펫·챌린지 검색"
                style={styles.searchButton}
                onPress={() => setSearchOpen(true)}
              >
                <SearchIcon width={20} height={20} color={colors.textSecondary} />
              </Pressable>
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
            isOwn={authUid != null && item.actor_user_id === authUid}
            onDelete={() => void deletePost(item.id, queryClient)}
            onEdit={() => setEditPost(item)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              아직 볼 게시물이 없어요.{'\n'}오늘 탭에서 첫 순간을 올려보세요!
            </Text>
          </View>
        }
      />
      {/* 펫·챌린지 탐색 — 모달이 열릴 때만 마운트한다: ChallengeCard testID가 홈
          캐러셀과 겹치므로 상시 마운트하면 E2E·접근성에서 두 개가 잡힌다. */}
      <Modal
        visible={searchOpen}
        animationType="slide"
        onRequestClose={() => setSearchOpen(false)}
      >
        {/* Modal 안에서는 SafeAreaView가 인셋을 못 받는 경우가 있어(실기: 검색창이
            노치에 걸림) 등록 화면과 같은 수동 인셋 패턴을 쓴다. */}
        <View style={[styles.searchModal, { paddingTop: insets.top + 12 }]}>
          {searchOpen && <PetChallengeSection />}
          <Pressable
            style={[styles.searchClose, { paddingBottom: insets.bottom + 14 }]}
            testID="home-search-close"
            accessibilityRole="button"
            accessibilityLabel="검색 닫기"
            onPress={() => setSearchOpen(false)}
          >
            <Text style={styles.searchCloseText}>닫기</Text>
          </Pressable>
        </View>
      </Modal>
      <EditPostModal
        post={editPost}
        onClose={() => setEditPost(null)}
        onSaved={() => {
          setEditPost(null);
          refresh();
          queryClient.invalidateQueries({ queryKey: ['pet-posts'] });
        }}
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

/** 게시물 soft delete 후 모든 목록 캐시를 비운다 — 피드·프로필 그리드·숏폼이 같은 행을 본다 */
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    marginRight: 56, // 우상단 전역 펫 스위처 아바타 자리 — 어떤 헤더 요소도 겹치지 않게
  },
  searchButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  challengeCarousel: { marginTop: 12 },
  challengeCarouselContent: { paddingHorizontal: 16 },
  searchModal: { flex: 1, backgroundColor: colors.bg },
  searchClose: { alignSelf: 'center', paddingVertical: 14 },
  searchCloseText: { fontSize: 15, fontFamily: fonts.bold, color: colors.primary },
  empty: { padding: 48, alignItems: 'center', backgroundColor: colors.bg },
  emptyText: {
    color: colors.textSecondary,
    fontFamily: fonts.regular,
    textAlign: 'center',
    lineHeight: 22,
  },
});
