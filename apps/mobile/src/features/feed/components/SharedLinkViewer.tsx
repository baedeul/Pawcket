// Presentation: 공유 링크로 들어온 대상을 보여준다 (PRD v2.0 §25.5 성장 루프의 마지막 단계)
//
// 왜 필요했나: universal link는 앱을 **열기만** 했다. AASA도 도메인도 정상이었는데
// 앱 쪽에 `/p/{id}`·`/@{handle}`를 받는 코드가 아예 없어서, 공유받은 사람은 홈 탭에
// 착지하고 정작 보러 온 게시물·프로필은 어디에도 없었다. 공유 루프가 마지막 한 칸에서
// 끊겨 있었다 — 링크를 눌러도 아무 일이 안 일어나니 성장 루프가 성립하지 않는다.
//
// 탭 이동 대신 모달로 띄운다. 공유받은 사람은 "그 게시물"을 보러 온 것이지 남의 홈
// 피드를 보러 온 게 아니고, 닫으면 원래 있던 자리로 돌아가는 편이 덜 놀랍다.
import { useEffect, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';

import { PostCard } from './PostCard';
import { ReportSheet } from './ReportSheet';
import { feedService, type Post } from '../services/feed-service';
import { PetPublicProfileModal } from '@/features/pets/components/PetPublicProfileModal';
import { petService } from '@/features/pets/services/pet-service';
import { parseDeepLink, type DeepLinkTarget } from '@/domain/deep-link';
import { type ReportReason } from '@/domain/report-tiers';
import { Center } from '@/components/Center';
import { colors, fonts } from '@/theme';

export function SharedLinkViewer() {
  const insets = useSafeAreaInsets();
  const [target, setTarget] = useState<DeepLinkTarget | null>(null);
  // 공유 링크로 들어온 단일 게시물은 피드 목록 밖이라 FeedScreen의 신고 상태를 못 쓴다 —
  // 이 뷰어 안에서 독립적으로 시트를 띄우고 제출한다 (신고 진입점 부재 — C-22·FR-11).
  const [reportPost, setReportPost] = useState<Post | null>(null);

  // 콜드 스타트(getInitialURL)와 실행 중 수신(url 이벤트) 모두 받는다 —
  // 초대 코드 처리(PendingInviteClaimer)와 같은 구조다. 두 관심사가 한 링크에 함께
  // 실릴 수 있어서(`/@handle?invite=CODE`) 서로를 소비하지 않고 각자 읽는다.
  useEffect(() => {
    void Linking.getInitialURL().then((url) => {
      const parsed = parseDeepLink(url);
      if (parsed) setTarget(parsed);
    });
    const sub = Linking.addEventListener('url', ({ url }) => {
      const parsed = parseDeepLink(url);
      if (parsed) setTarget(parsed);
    });
    return () => sub.remove();
  }, []);

  const handle = target?.kind === 'profile' ? target.handle : null;
  const profileQuery = useQuery({
    queryKey: ['shared-profile', handle],
    enabled: handle != null,
    queryFn: async () => {
      const r = await petService.getPublicProfileByHandle(handle!);
      return r.ok ? r.value : null;
    },
  });

  const postId = target?.kind === 'post' ? target.postId : null;
  const postQuery = useQuery({
    queryKey: ['shared-post', postId],
    enabled: postId != null,
    queryFn: async () => {
      const r = await feedService.getPost(postId!);
      return r.ok ? r.value : null;
    },
  });

  if (target?.kind === 'profile') {
    // 핸들 → petId 한 단계를 거친다. 공개 프로필 모달은 id를 받는다.
    return (
      <PetPublicProfileModal
        petId={profileQuery.data?.id ?? null}
        onClose={() => setTarget(null)}
      />
    );
  }

  if (target?.kind !== 'post') return null;

  const post = postQuery.data;
  return (
    <Modal visible animationType="slide" onRequestClose={() => setTarget(null)}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 },
        ]}
        testID="shared-post"
      >
        {postQuery.isLoading ? (
          <Center text="불러오는 중…" />
        ) : post ? (
          <PostCard
            post={post}
            liked={false}
            saved={false}
            onLike={() => {}}
            onComments={() => {}}
            onReport={() => setReportPost(post)}
            onAuthorPress={() => {}}
            onChanged={() => void postQuery.refetch()}
          />
        ) : (
          // 삭제됐거나 비공개로 바뀐 게시물. 링크는 남아 있어도 내용은 사라질 수 있다.
          <Center text="게시물을 찾을 수 없어요. 삭제됐을 수 있어요." />
        )}
        <Pressable style={styles.close} onPress={() => setTarget(null)} testID="shared-post-close">
          <Text style={styles.closeText}>닫기</Text>
        </Pressable>
      </ScrollView>
      <ReportSheet
        post={reportPost}
        onClose={() => setReportPost(null)}
        onSelect={(reason: ReportReason) => {
          const target = reportPost;
          setReportPost(null);
          if (target) void submitReport(target, reason);
        }}
      />
    </Modal>
  );
}

async function submitReport(post: Post, reason: ReportReason) {
  const result = await feedService.report('post', post.id, reason);
  Alert.alert(result.ok ? '신고가 접수됐어요' : '신고 실패', result.ok ? undefined : result.error.message);
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 0, backgroundColor: colors.bg, flexGrow: 1 },
  close: { alignSelf: 'center', paddingVertical: 20 },
  closeText: { fontSize: 15, fontFamily: fonts.bold, color: colors.primary },
});
