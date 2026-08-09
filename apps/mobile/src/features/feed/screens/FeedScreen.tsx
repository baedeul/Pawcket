// Presentation: 피드 탭 — 작성(사진 선택→EXIF 소거 업로드), 좋아요·저장·댓글·공유, 신고·차단 (PRD 7.1)
import { useState } from 'react';
import {
  Alert,
  Button,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';

import { feedService, type Post } from '../services/feed-service';
import { CommentsModal } from '../components/CommentsModal';
import { ReportSheet } from '../components/ReportSheet';
import { Screen } from '@/components/Screen';
import { type ReportReason } from '@/domain/report-tiers';
import { colors, fonts, radius } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

export function FeedScreen() {
  const queryClient = useQueryClient();
  const [commentsPost, setCommentsPost] = useState<string | null>(null);
  const [reportPost, setReportPost] = useState<Post | null>(null);

  const feedQuery = useQuery({
    queryKey: ['feed'],
    queryFn: async () => {
      const result = await feedService.listFeed();
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
  });

  const likesQuery = useQuery({
    queryKey: ['my-likes', (feedQuery.data ?? []).map((p) => p.id).join(',')],
    enabled: (feedQuery.data ?? []).length > 0,
    queryFn: async () => {
      const result = await feedService.listMyLikes(feedQuery.data!.map((p) => p.id));
      return result.ok ? result.value : new Set<string>();
    },
  });

  const savesQuery = useQuery({
    queryKey: ['my-saves', (feedQuery.data ?? []).map((p) => p.id).join(',')],
    enabled: (feedQuery.data ?? []).length > 0,
    queryFn: async () => {
      const result = await feedService.listMySaves(feedQuery.data!.map((p) => p.id));
      return result.ok ? result.value : new Set<string>();
    },
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['feed'] });
    queryClient.invalidateQueries({ queryKey: ['my-likes'] });
    queryClient.invalidateQueries({ queryKey: ['my-saves'] });
  };

  return (
    <Screen>
      <FlatList
        style={styles.list}
        data={feedQuery.data ?? []}
        keyExtractor={(p) => p.id}
        refreshing={feedQuery.isFetching}
        onRefresh={refresh}
        ListHeaderComponent={<Composer onPosted={refresh} />}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            liked={likesQuery.data?.has(item.id) ?? false}
            saved={savesQuery.data?.has(item.id) ?? false}
            onComments={() => setCommentsPost(item.id)}
            onReport={() => setReportPost(item)}
            onChanged={refresh}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              아직 볼 게시물이 없어요.{'\n'}오늘의 순간을 첫 게시물로 올려보세요!
            </Text>
          </View>
        }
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
          if (target) void submitReport(target, reason, refresh);
        }}
        onBlockAuthor={() => {
          const target = reportPost;
          setReportPost(null);
          if (target?.author_id) void blockAuthor(target.author_id, refresh);
        }}
      />
    </Screen>
  );
}

function Composer({ onPosted }: { onPosted: () => void }) {
  const [body, setBody] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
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
    if (!body.trim() && !photoUri) {
      Alert.alert('내용이나 사진을 추가해 주세요');
      return;
    }
    setPosting(true);
    const result = await feedService.createPost({
      body: body.trim() || null,
      petId: null,
      photo: photoUri ? { uri: photoUri } : null,
    });
    setPosting(false);
    if (result.ok) {
      setBody('');
      setPhotoUri(null);
      onPosted();
    } else {
      Alert.alert('게시 실패', result.error.message);
    }
  };

  return (
    <View style={styles.composer}>
      <TextInput
        style={styles.composerInput}
        placeholder="오늘의 순간을 공유해 보세요"
        value={body}
        onChangeText={setBody}
        multiline
      />
      {photoUri && <Image source={{ uri: photoUri }} style={styles.composerPreview} />}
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
  onComments,
  onReport,
  onChanged,
}: {
  post: Post;
  liked: boolean;
  saved: boolean;
  onComments: () => void;
  onReport: () => void;
  onChanged: () => void;
}) {
  const media = post.post_media[0];
  return (
    <View style={styles.card}>
      {media && (
        <Image
          source={{ uri: MEDIA_BASE + media.storage_path }}
          style={styles.image}
          resizeMode="cover"
        />
      )}
      {post.body != null && <Text style={styles.body}>{post.body}</Text>}
      <View style={styles.actions}>
        <Pressable
          style={styles.actionButton}
          onPress={async () => {
            await feedService.toggleLike(post.id);
            onChanged();
          }}
        >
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

async function blockAuthor(authorId: string, onChanged: () => void) {
  await feedService.blockUser(authorId);
  onChanged();
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.bg },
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
