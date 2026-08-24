// Presentation: 알림함 — 프로필 탭 종 아이콘의 목적지 (0035, 2026-08-25 재배선)
//
// ChallengeListScreen과 같은 뼈대: Modal > SwipeBack > Screen > ScreenHeader > FlatList.
// 탭스루 상세(게시물·펫 프로필)는 iOS에서 형제 Modal이 표시되지 않으므로 children으로
// 이 Modal **안에** 중첩해야 한다 (ChallengeListScreen에서 실기로 확인된 함정).
//
// 읽음 의미론: 열림 + 첫 페이지 도착 후 markAllRead(최신 created_at) — 배지(['notifications-unread'])만
// 무효화하고 목록은 그대로 둬서, 이번 열람 동안 미읽음 점이 유지된다(무엇이 새 알림인지 보이게).
import { useEffect, useRef, type ReactNode } from 'react';
import { FlatList, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';

import {
  notificationService,
  PAGE_SIZE,
  type NotificationItem,
} from '../services/notification-service';
import { formatRelativeTime } from '@/domain/relative-time';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ui';
import { SwipeBack } from '@/components/SwipeBack';
import { IcPaw } from '@/components/icons';
import { colors, fonts } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

function copyFor(item: NotificationItem): string {
  const actor = item.actor_pet?.name ?? '삭제된 프로필';
  const target = item.target_pet?.name;
  switch (item.category) {
    case 'like':
      return `${actor}님이 회원님의 게시물을 좋아해요`;
    case 'comment':
      return `${actor}님이 댓글을 남겼어요${item.body_preview ? `: "${item.body_preview}"` : ''}`;
    case 'follow':
      return target
        ? `${actor}님이 ${target}님을 팔로우하기 시작했어요`
        : `${actor}님이 팔로우하기 시작했어요`;
    case 'invite_accepted':
      return target
        ? `새 가족이 ${target}의 보호자로 함께하게 됐어요`
        : '새 가족이 보호자로 함께하게 됐어요';
  }
}

interface Props {
  visible: boolean;
  onClose: () => void;
  /** 행 탭 — like/comment는 post_id, follow/invite는 pet id로 분기 (호스트가 상세를 연다) */
  onOpenPost: (postId: string) => void;
  onOpenPet: (petId: string) => void;
  /** 중첩 상세 Modal — 형제로 두면 iOS에서 표시되지 않는다 */
  children?: ReactNode;
}

export function NotificationInboxScreen({ visible, onClose, onOpenPost, onOpenPet, children }: Props) {
  const queryClient = useQueryClient();

  const listQuery = useInfiniteQuery({
    queryKey: ['notifications'],
    enabled: visible,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const result = await notificationService.list(pageParam);
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
    getNextPageParam: (lastPage) =>
      lastPage.length === PAGE_SIZE ? (lastPage[lastPage.length - 1]?.created_at ?? undefined) : undefined,
  });

  const seen = new Set<string>();
  const items = (listQuery.data?.pages.flat() ?? []).filter((n) => {
    if (seen.has(n.id)) return false;
    seen.add(n.id);
    return true;
  });

  // 열람 = 읽음: 첫 페이지가 도착한 시점의 최신 created_at까지 서버에 읽음 처리.
  // 같은 열람 세션에서 두 번 부르지 않게 ref로 1회 가드.
  const markedRef = useRef(false);
  const newest = items[0]?.created_at;
  useEffect(() => {
    if (!visible) {
      markedRef.current = false;
      return;
    }
    if (markedRef.current || !newest) return;
    markedRef.current = true;
    void notificationService.markAllRead(newest).then(() => {
      void queryClient.invalidateQueries({ queryKey: ['notifications-unread'] });
    });
  }, [visible, newest, queryClient]);

  const onPressItem = (item: NotificationItem) => {
    if ((item.category === 'like' || item.category === 'comment') && item.post_id) {
      onOpenPost(item.post_id);
      return;
    }
    const petId = item.actor_pet?.id ?? item.target_pet?.id;
    if (petId) onOpenPet(petId); // 삭제 cascade로 둘 다 없으면 no-op
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SwipeBack onBack={onClose}>
        <Screen withBottom testID="notification-inbox">
          <ScreenHeader title="알림" onBack={onClose} backTestID="notification-inbox-back" />
          <FlatList
            data={items}
            keyExtractor={(n) => n.id}
            contentContainerStyle={styles.content}
            refreshing={listQuery.isRefetching}
            onRefresh={() => void queryClient.resetQueries({ queryKey: ['notifications'] })}
            onEndReachedThreshold={0.4}
            onEndReached={() => {
              if (listQuery.hasNextPage && !listQuery.isFetchingNextPage) {
                void listQuery.fetchNextPage();
              }
            }}
            renderItem={({ item }) => {
              // invite_accepted는 행위자가 사람이라 대상 펫 아바타로 렌더한다
              const avatarPet =
                item.category === 'invite_accepted'
                  ? (item.target_pet ?? item.actor_pet)
                  : (item.actor_pet ?? item.target_pet);
              return (
                <Pressable
                  style={styles.row}
                  onPress={() => onPressItem(item)}
                  testID={`notification-row-${item.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={copyFor(item)}
                >
                  {avatarPet?.avatar_path ? (
                    <Image source={{ uri: MEDIA_BASE + avatarPet.avatar_path }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, styles.avatarPaw]}>
                      <IcPaw width={20} height={20} color={colors.coral} />
                    </View>
                  )}
                  <View style={styles.body}>
                    <Text style={styles.copy} numberOfLines={2}>
                      {copyFor(item)}
                    </Text>
                    <Text style={styles.time}>{formatRelativeTime(item.created_at)}</Text>
                  </View>
                  {item.read_at == null && <View style={styles.unreadDot} />}
                </Pressable>
              );
            }}
            ListEmptyComponent={
              listQuery.isLoading ? null : (
                <View style={styles.emptyWrap} testID="notification-empty">
                  <Text style={styles.emptyTitle}>아직 알림이 없어요</Text>
                  <Text style={styles.emptySub}>
                    친구들이 좋아요·댓글을 남기면 여기에 모여요.
                  </Text>
                </View>
              )
            }
          />
        </Screen>
      </SwipeBack>
      {children}
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarPaw: { backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 3 },
  copy: { fontSize: 14, fontFamily: fonts.medium, color: colors.textPrimary, lineHeight: 20 },
  time: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.coral },
  emptyWrap: { alignItems: 'center', paddingTop: 96, gap: 8 },
  emptyTitle: { fontSize: 17, fontFamily: fonts.bold, color: colors.textPrimary },
  emptySub: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },
});
