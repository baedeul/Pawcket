// Presentation: 게시물 카드 — 홈 피드·단일 게시물 화면이 함께 쓴다 (Design §4-3, 2026-08-22 리디자인)
//
// 시안: 흰 라운드 카드, 코랄 틴트 발자국 아바타(사진 없을 때), 이름+@handle, 본문,
// 액션 행 = 좋아요·댓글(왼쪽) / 저장·공유(오른쪽). 신고는 공유 시트 안으로 들어갔다.
// 이 컴포넌트는 조회를 하지 않는다 — 좋아요·저장 상태와 콜백을 전부 밖에서 받는다.
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Post } from '../services/feed-service';
import { PostVideo } from './PostVideo';
import {
  IcBookmark,
  IcComment,
  IcHeart,
  IcHeartFilled,
  IcPaw,
  IcShare,
  MenuIcon,
} from '@/components/icons';
import { colors, fonts, radius, shadow } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

export function PostCard({
  post,
  liked,
  saved,
  onLike,
  onComments,
  onReport,
  onAuthorPress,
  onShare,
  onSave,
  onPressBody,
  isOwn = false,
  onDelete,
  onEdit,
}: {
  post: Post;
  liked: boolean;
  saved: boolean;
  onLike: () => void;
  onComments: () => void;
  /** 신고 — 공유 시트가 없는 호출부(단일 게시물 뷰어)를 위해 남긴다 */
  onReport: () => void;
  onAuthorPress: () => void;
  /** 호환용 — 카드는 더 이상 직접 뮤테이션하지 않는다(저장은 onSave) */
  onChanged?: () => void;
  /** 공유 시트 열기 — 없으면 신고 버튼을 그대로 노출한다 */
  onShare?: () => void;
  /** 저장 토글 — 없으면 feedService 직접 호출 대신 비활성 */
  onSave?: () => void;
  /** 카드 본문 탭 → 게시물 상세 */
  onPressBody?: () => void;
  /** 내 게시물이면 우측 하단에 소유자 메뉴(수정·삭제)가 뜬다 */
  isOwn?: boolean;
  onDelete?: () => void;
  onEdit?: () => void;
}) {
  const media = post.post_media[0];
  const avatar = post.author_pet?.avatar_path ?? null;
  return (
    <View style={styles.card}>
      <Pressable
        style={styles.authorRow}
        onPress={onAuthorPress}
        accessibilityRole="button"
        accessibilityLabel={post.author_pet ? `${post.author_pet.name} 프로필 보기` : undefined}
      >
        {avatar ? (
          <Image source={{ uri: MEDIA_BASE + avatar }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarPaw]}>
            <IcPaw width={22} height={22} color={colors.coral} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.authorName}>
            {post.author_pet ? `${post.author_pet.name}` : '삭제된 프로필'}
          </Text>
          {post.author_pet && <Text style={styles.authorHandle}>@{post.author_pet.handle}</Text>}
        </View>
      </Pressable>
      <Pressable onPress={onPressBody} disabled={!onPressBody} accessible={false}>
        {post.challenge && (
          <Text style={styles.challengeLabel}>🏆 {post.challenge.title} 인증</Text>
        )}
        {media && media.media_type === 'video' ? (
          <PostVideo
            uri={MEDIA_BASE + media.storage_path}
            poster={media.poster_path ? MEDIA_BASE + media.poster_path : null}
            style={styles.image}
          />
        ) : media ? (
          <Image
            source={{ uri: MEDIA_BASE + media.storage_path }}
            style={styles.image}
            resizeMode="cover"
          />
        ) : null}
        {post.body != null && <Text style={styles.body}>{post.body}</Text>}
      </Pressable>
      <View style={styles.actions}>
        <Pressable
          style={styles.actionButton}
          onPress={onLike}
          accessibilityRole="button"
          accessibilityLabel={`좋아요 ${post.like_count}`}
        >
          {liked ? (
            <IcHeartFilled width={22} height={22} color={colors.coral} />
          ) : (
            <IcHeart width={22} height={22} color={colors.textSecondary} />
          )}
          <Text style={[styles.actionText, liked && styles.actionLiked]}>{post.like_count}</Text>
        </Pressable>
        <Pressable
          style={styles.actionButton}
          onPress={onComments}
          accessibilityRole="button"
          accessibilityLabel={`댓글 ${post.comment_count}`}
        >
          <IcComment width={22} height={22} color={colors.textSecondary} />
          <Text style={styles.actionText}>{post.comment_count}</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        {onSave && (
          <Pressable
            style={styles.actionButton}
            onPress={onSave}
            accessibilityRole="button"
            accessibilityLabel={saved ? '저장됨' : '저장'}
          >
            <IcBookmark width={22} height={22} color={saved ? colors.primary : colors.textSecondary} />
          </Pressable>
        )}
        {onShare && (
          <Pressable
            style={styles.actionButton}
            onPress={onShare}
            testID="post-share"
            accessibilityRole="button"
            accessibilityLabel="공유"
          >
            <IcShare width={22} height={22} color={colors.textSecondary} />
          </Pressable>
        )}
        {/* 신고 진입점 — 공유 시트가 있어도 항상 노출한다. 시안은 신고를 공유 시트 안에
            넣었지만, 그 경로만으로는 onShare가 항상 주어지는 피드에서 신고 진입점이
            사실상 사라진다(C-22·FR-11) — 카드 액션 행에도 남겨 이중 진입을 보장한다. */}
        <Pressable
          style={styles.actionButton}
          onPress={onReport}
          testID="post-report"
          accessibilityRole="button"
          accessibilityLabel="이 게시물 신고"
        >
          <Text style={styles.actionText}>신고</Text>
        </Pressable>
        {/* 소유자 메뉴 — 제일 오른쪽. 수정은 내용만 바꾸고, 삭제는 soft delete */}
        {isOwn && onDelete && (
          <Pressable
            style={styles.actionButton}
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
            <MenuIcon width={20} height={20} color={colors.textSecondary} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 14,
    padding: 16,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarPaw: { backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
  authorName: { fontSize: 16, fontFamily: fonts.bold, color: colors.textPrimary },
  authorHandle: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 1 },
  challengeLabel: {
    fontSize: 12,
    fontFamily: fonts.medium,
    color: colors.primaryDeep,
    marginBottom: 8,
  },
  image: { width: '100%', aspectRatio: 1, borderRadius: 20, backgroundColor: colors.checkIdle },
  body: { fontSize: 15, lineHeight: 23, fontFamily: fonts.regular, marginTop: 10, color: colors.textPrimary },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 12 },
  actionButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  actionText: { fontSize: 14, fontFamily: fonts.medium, color: colors.textSecondary },
  actionLiked: { color: colors.coral },
});
