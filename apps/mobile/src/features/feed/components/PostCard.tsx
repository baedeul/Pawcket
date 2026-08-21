// Presentation: 게시물 카드 — 홈 피드와 단일 게시물 화면이 함께 쓴다 (Design §4-3)
//
// FeedScreen 안에 있던 것을 꺼냈다. 공유 링크(`/p/{id}`)로 들어온 게시물을 보여주려면
// 같은 카드가 두 곳에 필요한데, 화면 안에 있으면 복사본이 생기고 둘이 갈라진다.
// (설계 §4-3이 "PostCard를 추출해 공유"라고 적어 둔 자리다.)
//
// 이 컴포넌트는 조회를 하지 않는다 — 좋아요·저장 상태와 콜백을 전부 밖에서 받는다.
// 화면마다 다른 목록 쿼리를 갖고 있고, 그 캐시 무효화도 화면이 알아야 하기 때문이다.
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { feedService } from '../services/feed-service';
import type { Post } from '../services/feed-service';
import { MenuIcon } from '@/components/icons';
import { colors, fonts } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

export function PostCard({
  post,
  liked,
  saved,
  onLike,
  onComments,
  onReport,
  onAuthorPress,
  onChanged,
  isOwn = false,
  onDelete,
  onEdit,
}: {
  post: Post;
  liked: boolean;
  saved: boolean;
  onLike: () => void;
  onComments: () => void;
  onReport: () => void;
  onAuthorPress: () => void;
  onChanged: () => void;
  /** 내 게시물이면 우측 하단에 소유자 메뉴(수정·삭제)가 뜬다 */
  isOwn?: boolean;
  onDelete?: () => void;
  onEdit?: () => void;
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
        {/* 소유자 메뉴 — 제일 오른쪽 하단. 수정은 내용만 바꾸고, 삭제는 soft delete라
            복구 여지가 있지만 사용자에겐 사라지는 행동이므로 확인을 거친다. */}
        {isOwn && onDelete && (
          <Pressable
            style={[styles.actionButton, styles.menuButton]}
            testID="post-menu"
            accessibilityRole="button"
            accessibilityLabel="내 게시물 관리"
            onPress={() =>
              Alert.alert('내 게시물', undefined, [
                { text: '취소', style: 'cancel' },
                ...(onEdit ? [{ text: '수정', onPress: onEdit }] : []),
                {
                  text: '삭제',
                  style: 'destructive' as const,
                  onPress: () =>
                    Alert.alert('게시물을 삭제할까요?', '피드에서 사라져요.', [
                      { text: '취소', style: 'cancel' },
                      { text: '삭제', style: 'destructive', onPress: onDelete },
                    ]),
                },
              ])
            }
          >
            <MenuIcon width={18} height={18} color={colors.textSecondary} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.cardBorder,
    backgroundColor: colors.bg,
  },
  authorRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 8 },
  authorName: { fontSize: 14, fontFamily: fonts.bold, color: colors.textPrimary },
  authorHandle: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  challengeLabel: {
    fontSize: 12,
    fontFamily: fonts.medium,
    color: colors.primaryDeep,
    marginBottom: 6,
  },
  image: { width: '100%', aspectRatio: 1, borderRadius: 12, backgroundColor: colors.checkIdle },
  body: { fontSize: 15, fontFamily: fonts.regular, marginTop: 8, color: colors.textPrimary },
  actions: { flexDirection: 'row', gap: 16, marginTop: 8, alignItems: 'center' },
  actionButton: { paddingVertical: 4 },
  menuButton: { marginLeft: 'auto' },
  actionText: { fontSize: 14, fontFamily: fonts.medium, color: colors.textSecondary },
  actionLiked: { color: colors.coral },
  actionSaved: { color: colors.primary },
});
