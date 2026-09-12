// Presentation: 숏폼 탭 — 세로 페이징 영상 피드 + 업로드 (PRD v2.0 §7.3, Design v2.0 §5.1)
// AI 릴스 생성(게이트 2)은 이 탭에 진입점이 추가된다. V1은 사용자 업로드만.
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewToken,
} from 'react-native';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from '@react-navigation/native';
import { useVideoPlayer, VideoView } from 'expo-video';

import { shortsService, SHORTS_PAGE_SIZE, type ShortPost } from '../services/shorts-service';
import { buildShortsLoop } from '@/domain/shorts-loop';
import { lastSeenAt, markSeen } from '@/lib/seen-store';
import { ShortComposeFlow, useShortCompose } from '../components/ShortComposeFlow';
import { feedService } from '@/features/feed/services/feed-service';
import { CommentsModal } from '@/features/feed/components/CommentsModal';
import { EditPostModal } from '@/features/feed/components/EditPostModal';
import { ReportSheet } from '@/features/feed/components/ReportSheet';
import { useActivePet } from '@/features/pets/active-pet-context';
import { useAuthUserId } from '@/services/use-auth-user-id';
import { track } from '@/services/analytics';
import { Screen } from '@/components/Screen';
import { IcComment, IcFlag, IcHeart, IcHeartFilled, IcShare, MenuIcon } from '@/components/icons';
import { PillButton } from '@/components/ui';
import { colors, fonts, shadow } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

export function ShortsScreen() {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  const authUid = useAuthUserId(); // 소유자 메뉴(삭제) 판정용
  const [listHeight, setListHeight] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [commentsPost, setCommentsPost] = useState<string | null>(null);
  const [reportPost, setReportPost] = useState<ShortPost | null>(null);
  const [editPost, setEditPost] = useState<ShortPost | null>(null);
  const compose = useShortCompose();

  // keyset 무한 로드 — listShorts(before)는 처음부터 커서를 지원했지만 호출자가 없었다
  const shortsQuery = useInfiniteQuery({
    queryKey: ['shorts'],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const result = await shortsService.listShorts(pageParam);
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
    getNextPageParam: (lastPage) =>
      lastPage.length === SHORTS_PAGE_SIZE
        ? (lastPage[lastPage.length - 1]?.created_at ?? undefined)
        : undefined,
  });
  // 리사이클 바퀴 수 — 신선분을 다 본 뒤 스와이프할 때마다 한 바퀴씩 lazy append
  const [cycles, setCycles] = useState(0);
  const fresh = (() => {
    const dedupe = new Set<string>();
    return (shortsQuery.data?.pages.flat() ?? []).filter((p) =>
      dedupe.has(p.id) ? false : (dedupe.add(p.id), true),
    );
  })();

  const likesQuery = useQuery({
    queryKey: ['my-likes-shorts', fresh.map((p) => p.id).join(',')],
    enabled: fresh.length > 0,
    queryFn: async () => {
      const result = await feedService.listMyLikes(fresh.map((p) => p.id));
      return result.ok ? result.value : new Set<string>();
    },
  });

  const refresh = () => {
    setCycles(0); // 새 콘텐츠가 오면 루프를 처음부터
    queryClient.invalidateQueries({ queryKey: ['shorts'] });
    queryClient.invalidateQueries({ queryKey: ['my-likes-shorts'] });
    // 숏폼도 프로필 그리드에 쌓인다 (2026-08-21) — 업로드·수정·삭제가 같은 행을 본다
    queryClient.invalidateQueries({ queryKey: ['pet-posts'] });
  };

  // short_viewed는 "떠날 때" 발행한다 — watched_ms(체류시간)가 §10 페이로드다.
  const viewingRef = useRef<{ id: string; since: number } | null>(null);
  const flushShortView = (nextId: string | null) => {
    const prev = viewingRef.current;
    if (prev && prev.id !== nextId) {
      const watched = Date.now() - prev.since;
      track('short_viewed', { post_id: prev.id, watched_ms: watched });
      // 1초 이상 본 것만 시청으로 — 스와이프 통과는 "본 것"이 아니다 (리사이클 정렬 축)
      if (watched >= 1000) markSeen([prev.id]);
    }
    viewingRef.current = nextId ? { id: nextId, since: Date.now() } : null;
  };
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems[0];
      if (first?.index != null) {
        setActiveIndex(first.index);
        flushShortView((first.item as ShortPost).id);
      }
    },
  );
  useEffect(() => () => flushShortView(null), []); // 탭 이탈·언마운트 시 마지막 시청분 발행

  // 영상 선택 → 편집(트림·커버·음소거) → 업로드 시트 — ShortComposeFlow가 3단계를 잇는다

  const shorts = buildShortsLoop<ShortPost>({ fresh, cycles, lastSeenAt, minUniqueForRecycle: 5 });
  // 탭을 떠나면 재생을 멈춘다 — 다른 탭에서 소리·배터리가 계속 나가던 문제 (점검 추가 위험 1)
  const isFocused = useIsFocused();

  return (
    <Screen>
      <View style={styles.container} onLayout={(e) => setListHeight(e.nativeEvent.layout.height)}>
        {shorts.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              아직 숏폼이 없어요.{'\n'}우리 아이의 첫 순간을 영상으로 올려보세요!
            </Text>
          </View>
        ) : (
          listHeight > 0 && (
            <FlatList
              data={shorts}
              keyExtractor={(p) => p.listKey}
              pagingEnabled
              onEndReachedThreshold={1.5}
              onEndReached={() => {
                if (shortsQuery.hasNextPage && !shortsQuery.isFetchingNextPage) {
                  void shortsQuery.fetchNextPage();
                } else if (!shortsQuery.hasNextPage && fresh.length >= 5) {
                  setCycles((c) => c + 1); // 끝없는 스와이프 — 다음 바퀴 lazy append
                }
              }}
              showsVerticalScrollIndicator={false}
              snapToInterval={listHeight}
              decelerationRate="fast"
              onViewableItemsChanged={onViewableItemsChanged.current}
              viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
              renderItem={({ item, index }) => (
                <ShortItem
                  post={item}
                  height={listHeight}
                  active={isFocused && index === activeIndex}
                  liked={likesQuery.data?.has(item.id) ?? false}
                  onLike={async () => {
                    if (!activePetId) {
                      Alert.alert('반려동물을 먼저 등록해 주세요');
                      return;
                    }
                    await feedService.toggleLike(item.id, activePetId);
                    refresh();
                  }}
                  onComments={() => setCommentsPost(item.id)}
                  onReport={() => setReportPost(item)}
                  isOwn={authUid != null && item.actor_user_id === authUid}
                  onMenu={() => {
                    Alert.alert('내 영상', undefined, [
                      { text: '취소', style: 'cancel' },
                      { text: '수정', onPress: () => setEditPost(item) },
                      {
                        text: '삭제',
                        style: 'destructive',
                        onPress: () =>
                          Alert.alert('숏폼을 삭제할까요?', '피드에서 사라져요.', [
                            { text: '취소', style: 'cancel' },
                            {
                              text: '삭제',
                              style: 'destructive',
                              onPress: () =>
                                void feedService.deletePost(item.id).then((r) => {
                                  if (!r.ok) {
                                    Alert.alert('삭제하지 못했어요', r.error.message);
                                    return;
                                  }
                                  refresh();
                                }),
                            },
                          ]),
                      },
                    ]);
                  }}
                />
              )}
            />
          )
        )}
        {/* 헤더 오버레이 — 제목 + 업로드 필. 우상단은 전역 펫 스위처 자리(right 64) */}
        <View style={styles.headerOverlay} pointerEvents="box-none">
          <Text style={styles.headerTitle}>숏폼</Text>
          <PillButton
            title="영상 올리기"
            small
            onPress={() => void compose.open()}
            testID="short-upload"
            accessibilityLabel="영상 올리기"
            style={styles.uploadPill}
          />
        </View>
        <ShortComposeFlow
          state={compose}
          onUploaded={() => {
            Alert.alert('업로드 완료!', '숏폼이 게시됐어요.');
            refresh();
          }}
        />
      </View>
      <EditPostModal
        post={editPost}
        onClose={() => setEditPost(null)}
        onSaved={() => {
          setEditPost(null);
          refresh();
        }}
      />
      <CommentsModal
        postId={commentsPost}
        onClose={() => setCommentsPost(null)}
        onChanged={refresh}
      />
      <ReportSheet
        post={reportPost}
        onClose={() => setReportPost(null)}
        onSelect={(reason) => {
          const target = reportPost;
          setReportPost(null);
          if (target) {
            // 결과를 보고 알린다 — 실패도 "접수"로 안내하던 결함 (#23)
            void feedService.report('post', target.id, reason).then((r) => {
              Alert.alert(r.ok ? '신고가 접수됐어요' : '신고하지 못했어요', r.ok ? undefined : r.error.message);
              if (r.ok) refresh();
            });
          }
        }}
        onBlockAuthor={() => {
          const target = reportPost;
          setReportPost(null);
          if (target?.actor_user_id) {
            void feedService.blockUser(target.actor_user_id).then(refresh);
          }
        }}
      />
    </Screen>
  );
}

function ShortItem({
  post,
  height,
  active,
  liked,
  onLike,
  onComments,
  onReport,
  isOwn,
  onMenu,
}: {
  post: ShortPost;
  height: number;
  active: boolean;
  liked: boolean;
  onLike: () => void;
  onComments: () => void;
  onReport: () => void;
  /** 내 숏폼이면 레일 맨 아래(우측 하단)에 소유자 메뉴(수정·삭제)가 뜬다 */
  isOwn: boolean;
  onMenu: () => void;
}) {
  const video = post.post_media.find((m) => m.media_type === 'video');
  const uri = video ? MEDIA_BASE + video.storage_path : null;
  const poster = video?.poster_path ? MEDIA_BASE + video.poster_path : null;
  const [ready, setReady] = useState(false);

  // 음소거 기본 시작 (Design v2.0 §5.4) — 탭으로 해제
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
  });

  // 플레이어가 준비되기 전엔 커버(poster)를 깔아 첫 프레임 공백을 가린다
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => setReady(status === 'readyToPlay'));
    return () => sub.remove();
  }, [player]);

  // 화면에 보이는 항목만 재생 — 이탈 시 일시정지 (렌더 밖 side effect)
  useEffect(() => {
    if (active) {
      player.play();
    } else {
      player.pause();
    }
  }, [active, player]);

  return (
    <View style={[styles.item, { height }]}>
      {uri && (
        <Pressable
          style={styles.videoWrap}
          onPress={() => {
            player.muted = !player.muted;
          }}
          testID="short-video"
          accessibilityRole="button"
          accessibilityLabel="소리 켜기/끄기"
        >
          <VideoView player={player} style={styles.video} contentFit="cover" nativeControls={false} />
          {poster && !ready && <Image source={{ uri: poster }} style={[styles.video, styles.poster]} />}
        </Pressable>
      )}

      <View style={styles.overlay}>
        {/* 라벨 — 이름·핸들을 두 줄로 나눴지만 E2E(흐름 09)는 "이름 @핸들" 한 문자열로 찾는다.
            컨테이너가 아니라 이 Text에만 건다 — 컨테이너에 걸면 본문 Text가 계층에서 사라진다. */}
        <Text
          style={styles.author}
          accessibilityLabel={post.author_pet ? `${post.author_pet.name} @${post.author_pet.handle}` : '삭제된 프로필'}
        >
          {post.author_pet ? post.author_pet.name : '삭제된 프로필'}
        </Text>
        {post.author_pet && <Text style={styles.handle}>@{post.author_pet.handle}</Text>}
        {post.challenge && <Text style={styles.challengeTag}>🏆 {post.challenge.title}</Text>}
        {post.body != null && (
          <Text style={styles.body} numberOfLines={2}>
            {post.body}
          </Text>
        )}
      </View>

      <View style={styles.rail}>
        {/* 라벨에 카운트 포함 — iOS 라벨 병합 규약상 E2E가 상태 전환을 관측하는 유일한 경로 */}
        <Pressable
          onPress={onLike}
          style={styles.railButton}
          testID="short-like"
          accessibilityRole="button"
          accessibilityLabel={`좋아요 ${post.like_count}`}
        >
          {liked ? (
            <IcHeartFilled width={28} height={28} color={colors.coral} />
          ) : (
            <IcHeart width={28} height={28} color="#ffffff" />
          )}
          <Text style={[styles.railText, liked && styles.railLiked]}>{post.like_count}</Text>
        </Pressable>
        <Pressable onPress={onComments} style={styles.railButton} testID="short-comments" accessibilityRole="button" accessibilityLabel="댓글">
          <IcComment width={28} height={28} color="#ffffff" />
          <Text style={styles.railText}>{post.comment_count}</Text>
        </Pressable>
        <Pressable
          onPress={() => void feedService.sharePost(post)}
          style={styles.railButton}
          testID="short-share"
          accessibilityRole="button"
          accessibilityLabel="이 영상 공유"
        >
          <IcShare width={28} height={28} color="#ffffff" />
        </Pressable>
        <Pressable
          onPress={onReport}
          style={styles.railButton}
          testID="short-report"
          accessibilityRole="button"
          accessibilityLabel="이 영상 신고"
        >
          <IcFlag width={26} height={26} color="#ffffff" />
        </Pressable>
        {isOwn && (
          <Pressable
            onPress={onMenu}
            style={styles.railButton}
            testID="short-menu"
            accessibilityRole="button"
            accessibilityLabel="내 영상 관리"
          >
            <MenuIcon width={22} height={22} color="#ffffff" />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  item: { width: '100%', backgroundColor: '#000000' },
  videoWrap: { ...StyleSheet.absoluteFillObject },
  video: { width: '100%', height: '100%' },
  poster: { position: 'absolute', top: 0, left: 0 },
  overlay: { position: 'absolute', left: 20, right: 90, bottom: 32, gap: 6 },
  author: { color: '#ffffff', fontSize: 22, fontFamily: fonts.bold },
  handle: { color: colors.reelSubtext, fontSize: 13, fontFamily: fonts.regular },
  challengeTag: { color: colors.creamOverlay, fontSize: 12, fontFamily: fonts.medium },
  body: { color: '#ffffff', fontSize: 14, fontFamily: fonts.regular, lineHeight: 20 },
  rail: {
    position: 'absolute',
    right: 12,
    bottom: 44,
    gap: 18,
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 10,
    borderRadius: 30,
    backgroundColor: 'rgba(17,23,20,0.38)',
  },
  railButton: { alignItems: 'center', gap: 4 },
  railText: { color: '#ffffff', fontSize: 12, fontFamily: fonts.medium, textAlign: 'center' },
  railLiked: { color: colors.coral },
  headerOverlay: {
    position: 'absolute',
    top: 10,
    left: 20,
    right: 64, // 우상단 전역 펫 스위처 아바타(right:16, 40px)와 겹치지 않게
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { color: '#ffffff', fontSize: 28, fontFamily: fonts.bold, textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 6 },
  uploadPill: { ...shadow.float },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyText: {
    color: '#ffffff',
    fontFamily: fonts.regular,
    textAlign: 'center',
    lineHeight: 22,
  },
});
