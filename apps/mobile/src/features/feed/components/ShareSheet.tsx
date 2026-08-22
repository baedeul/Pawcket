// Presentation: 게시물 공유 시트 (시안 05) — 친구에게 보내기 · 링크 복사 · 챌린지에 공유 · 신고하기 + 게시물 저장
//
// 네이티브 클립보드 의존성을 추가하지 않는다(기존 dev-client 보호) — "링크 복사"는
// OS 공유 시트에 링크만 실어 보낸다(복사 항목이 거기 있다). "챌린지에 공유"는 작성
// 플로우의 챌린지 연결과 중복이라 안내만 한다.
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { feedService, type Post } from '../services/feed-service';
import { BottomSheet, IconCircle, PillButton } from '@/components/ui';
import { IcBookmark, IcClose, IcFlag, IcLink, IcSend, IcTrophy } from '@/components/icons';
import { colors, fonts } from '@/theme';

interface Props {
  post: Post | null;
  saved: boolean;
  onClose: () => void;
  onReport: () => void;
  onSaveToggle: () => void;
}

export function ShareSheet({ post, saved, onClose, onReport, onSaveToggle }: Props) {
  const actions = [
    {
      key: 'send',
      icon: IcSend,
      label: '친구에게 보내기',
      tone: 'green' as const,
      onPress: () => {
        if (post) void feedService.sharePost(post);
        onClose();
      },
    },
    {
      key: 'link',
      icon: IcLink,
      label: '링크 복사',
      tone: 'green' as const,
      onPress: () => {
        if (post) void Share.share({ message: `https://pawcketapp.com/p/${post.id}` });
        onClose();
      },
    },
    {
      key: 'challenge',
      icon: IcTrophy,
      label: '챌린지에 공유',
      tone: 'green' as const,
      onPress: () => {
        onClose();
        Alert.alert('챌린지에 공유', '새 게시물을 만들 때 "챌린지 연결"로 인증할 수 있어요.');
      },
    },
    {
      key: 'report',
      icon: IcFlag,
      label: '신고하기',
      tone: 'coral' as const,
      onPress: () => {
        onClose();
        onReport();
      },
    },
  ];
  return (
    <BottomSheet visible={post != null} onClose={onClose} testID="share-sheet">
      <Pressable style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={10}>
        <IcClose width={18} height={18} color={colors.textSecondary} />
      </Pressable>
      <Text style={styles.title}>게시물 공유하기</Text>
      <View style={styles.grid}>
        {actions.map((a) => (
          <Pressable
            key={a.key}
            style={styles.action}
            onPress={a.onPress}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            testID={`share-${a.key}`}
          >
            <View style={[styles.circle, a.tone === 'coral' ? styles.circleCoral : styles.circleGreen]}>
              <a.icon width={30} height={30} color="#ffffff" />
            </View>
            <Text style={styles.actionLabel}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.divider} />
      <PillButton
        title={saved ? '저장 취소' : '게시물 저장'}
        icon={IcBookmark}
        onPress={() => {
          onSaveToggle();
          onClose();
        }}
        testID="share-save"
      />
    </BottomSheet>
  );
}

// IconCircle은 틴트 배경용이라 여기선 단색 원을 직접 그린다 (시안: 그린/코랄 솔리드)
void IconCircle;

const styles = StyleSheet.create({
  close: { position: 'absolute', right: 16, top: 16, zIndex: 2, width: 32, height: 32, borderRadius: 16, backgroundColor: colors.checkIdle, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary, textAlign: 'center', marginVertical: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', rowGap: 22, paddingHorizontal: 8 },
  action: { width: '42%', alignItems: 'center', gap: 10 },
  circle: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
  circleGreen: { backgroundColor: '#5ea58a' },
  circleCoral: { backgroundColor: colors.coral },
  actionLabel: { fontSize: 15, fontFamily: fonts.medium, color: colors.textPrimary },
  divider: { height: 1, backgroundColor: colors.primarySoft, marginVertical: 20 },
});
