// Presentation: 게시물 상세 + 댓글 (시안 04) — 게시물 카드 · 댓글 N · 댓글 목록 · 입력 바(코랄 전송)
// FR-10 댓글 모달이 확장된 형태다. post를 주면 위에 게시물 카드를, 없으면 댓글만 보여준다
// (숏폼 댓글은 영상 위에 떠 있으므로 post 없이 연다).
import { useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';

import { COMMENTS_PAGE_SIZE, feedService, type Comment, type Post } from '../services/feed-service';
import { PostVideo } from './PostVideo';
import { ReportSheet } from './ReportSheet';
import { type ReportReason } from '@/domain/report-tiers';
import { useAuthUserId } from '@/services/use-auth-user-id';
import { Screen } from '@/components/Screen';
import { SwipeBack } from '@/components/SwipeBack';
import { ScreenHeader } from '@/components/ui';
import { IcPaw, IcSend } from '@/components/icons';
import { useActivePet } from '@/features/pets/active-pet-context';
import { colors, fonts, radius, shadow } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

interface Props {
  postId: string | null; // null이면 닫힘
  /** 있으면 상단에 게시물 카드를 그린다 (홈 피드 → 상세) */
  post?: Post | null;
  onClose: () => void;
  onChanged: () => void;
}

export function CommentsModal({ postId, post, onClose, onChanged }: Props) {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  const [body, setBody] = useState('');
  const authUid = useAuthUserId();
  const [reportComment, setReportComment] = useState<Comment | null>(null);

  // 최신 페이지부터 받고, "이전 댓글 더 보기"로 오래된 페이지를 앞에 붙인다 (#26)
  const commentsQuery = useInfiniteQuery({
    queryKey: ['comments', postId],
    enabled: postId != null,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const result = await feedService.listComments(postId!, pageParam);
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
    getNextPageParam: (last) => (last.length === COMMENTS_PAGE_SIZE ? last[0]!.created_at : undefined),
  });

  const removeComment = (comment: Comment) => {
    Alert.alert('댓글을 삭제할까요?', undefined, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => {
          void feedService.deleteComment(comment.id).then((r) => {
            if (!r.ok) {
              Alert.alert('삭제하지 못했어요', r.error.message);
              return;
            }
            queryClient.invalidateQueries({ queryKey: ['comments', postId] });
            onChanged();
          });
        },
      },
    ]);
  };

  const submitCommentReport = (comment: Comment, reason: ReportReason) => {
    setReportComment(null);
    void feedService.report('comment', comment.id, reason).then((r) => {
      Alert.alert(r.ok ? '신고가 접수됐어요' : '신고하지 못했어요', r.ok ? undefined : r.error.message);
    });
  };

  const submit = async () => {
    if (!body.trim() || !postId) return;
    if (!activePetId) {
      Alert.alert('반려동물을 먼저 등록해 주세요', '댓글은 내 펫 명의로 남아요.');
      return;
    }
    const result = await feedService.addComment(postId, activePetId, body.trim());
    if (!result.ok) {
      Alert.alert('댓글 실패', result.error.message);
      return;
    }
    setBody('');
    queryClient.invalidateQueries({ queryKey: ['comments', postId] });
    onChanged(); // comment_count 캐시 갱신 (0003 카운터 트리거)
  };

  // 페이지는 최신 → 과거 순으로 쌓이므로 뒤집어 이어 붙이면 오래된 순이 된다
  const comments = [...(commentsQuery.data?.pages ?? [])].reverse().flat();
  const media = post?.post_media[0];

  return (
    <Modal visible={postId != null} animationType="slide" onRequestClose={onClose}>
      <SwipeBack onBack={onClose}>
      <Screen withBottom>
        {/* 입력 바가 키보드 위로 올라와야 한다 — 가려지면 전송 탭이 키보드(받아쓰기 키)에
            떨어져 iOS 시스템 대화상자가 뜬다(E2E 흐름 09로 확인). */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScreenHeader
          title={post ? '게시물' : '댓글'}
          onBack={onClose}
          right={
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8}>
              <Text style={styles.closeText}>닫기</Text>
            </Pressable>
          }
        />
        <FlatList
          data={comments}
          keyExtractor={(c) => c.id}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <>
              {post && (
                <View style={styles.postCard}>
                  <View style={styles.authorRow}>
                    {post.author_pet?.avatar_path ? (
                      <Image source={{ uri: MEDIA_BASE + post.author_pet.avatar_path }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, styles.avatarPaw]}>
                        <IcPaw width={20} height={20} color={colors.coral} />
                      </View>
                    )}
                    <View>
                      <Text style={styles.authorName}>{post.author_pet?.name ?? '삭제된 프로필'}</Text>
                      {post.author_pet && <Text style={styles.authorHandle}>@{post.author_pet.handle}</Text>}
                    </View>
                  </View>
                  {media && media.media_type === 'video' ? (
                    <PostVideo
                      uri={MEDIA_BASE + media.storage_path}
                      poster={media.poster_path ? MEDIA_BASE + media.poster_path : null}
                      style={styles.postImage}
                    />
                  ) : media ? (
                    <Image source={{ uri: MEDIA_BASE + media.storage_path }} style={styles.postImage} />
                  ) : null}
                  {post.body != null && <Text style={styles.postBody}>{post.body}</Text>}
                  <Text style={styles.postMeta}>♥ {post.like_count} · 💬 {post.comment_count}</Text>
                </View>
              )}
              <Text style={styles.sectionTitle}>댓글 {post ? post.comment_count : comments.length}</Text>
              {commentsQuery.hasNextPage ? (
                <Pressable
                  onPress={() => void commentsQuery.fetchNextPage()}
                  disabled={commentsQuery.isFetchingNextPage}
                  accessibilityRole="button"
                  testID="comments-load-older"
                  style={styles.loadOlder}
                >
                  <Text style={styles.loadOlderText}>
                    {commentsQuery.isFetchingNextPage ? '불러오는 중…' : '이전 댓글 더 보기'}
                  </Text>
                </Pressable>
              ) : null}
            </>
          }
          renderItem={({ item }) => (
            <View style={styles.commentRow}>
              <View style={[styles.commentAvatar]}>
                <IcPaw width={18} height={18} color={colors.coral} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.commentAuthor}>
                  {item.author_pet ? item.author_pet.name : item.actor_user_id ? '가족·이웃' : '탈퇴한 사용자'}
                </Text>
                <Text style={styles.commentBody}>{item.body}</Text>
              </View>
              {/* 본인 댓글은 삭제, 남의 댓글은 신고 — 둘 다 없던 동선 (#33) */}
              {authUid != null && item.actor_user_id === authUid ? (
                <Pressable
                  onPress={() => removeComment(item)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="댓글 삭제"
                  testID={`comment-delete-${item.id}`}
                >
                  <Text style={styles.commentAction}>삭제</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => setReportComment(item)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="댓글 신고"
                  testID={`comment-report-${item.id}`}
                >
                  <Text style={styles.commentAction}>신고</Text>
                </Pressable>
              )}
            </View>
          )}
          ListEmptyComponent={<Text style={styles.empty}>첫 댓글을 남겨보세요</Text>}
        />
        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            placeholder="따뜻한 댓글을 남겨주세요"
            placeholderTextColor={colors.textDisabled}
            value={body}
            onChangeText={setBody}
            testID="comment-input"
            accessibilityLabel="댓글 입력"
          />
          <Pressable
            style={styles.send}
            onPress={() => void submit()}
            accessibilityRole="button"
            accessibilityLabel="등록"
            testID="comment-submit"
          >
            <IcSend width={20} height={20} color="#ffffff" />
          </Pressable>
        </View>
        </KeyboardAvoidingView>
      </Screen>
      </SwipeBack>
      <ReportSheet
        visible={reportComment != null}
        onClose={() => setReportComment(null)}
        onSelect={(reason) => reportComment && submitCommentReport(reportComment, reason)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  closeText: { fontSize: 15, fontFamily: fonts.medium, color: colors.textSecondary },
  content: { paddingHorizontal: 20, paddingBottom: 24 },
  postCard: { backgroundColor: colors.card, borderRadius: radius.cardLg, padding: 16, ...shadow.card, marginBottom: 8 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarPaw: { backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
  authorName: { fontSize: 16, fontFamily: fonts.bold, color: colors.textPrimary },
  authorHandle: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  postImage: { width: '100%', aspectRatio: 1, borderRadius: 20, backgroundColor: colors.checkIdle },
  postBody: { fontSize: 15, lineHeight: 23, fontFamily: fonts.regular, color: colors.textPrimary, marginTop: 10 },
  postMeta: { fontSize: 13, fontFamily: fonts.medium, color: colors.textSecondary, marginTop: 10 },
  sectionTitle: { fontSize: 18, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 14, marginBottom: 8 },
  commentRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  commentAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
  commentAuthor: { fontSize: 14, fontFamily: fonts.bold, color: colors.textPrimary },
  commentBody: { fontSize: 14, fontFamily: fonts.regular, color: colors.textPrimary, marginTop: 2 },
  commentAction: { fontSize: 12, fontFamily: fonts.medium, color: colors.textSecondary, paddingVertical: 12 },
  loadOlder: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 12 },
  loadOlderText: { fontSize: 13, fontFamily: fonts.medium, color: colors.primaryDeep },
  empty: { paddingVertical: 24, textAlign: 'center', fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.bg },
  input: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 16,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textPrimary,
    backgroundColor: colors.checkIdle,
  },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center' },
});
