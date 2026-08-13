// Presentation: 챌린지 카드 — 홈 캐러셀·발견 탭 공용 (PRD v2.0 §7.1)
// "사람 → 챌린지 ← 사람" 연결 구조의 진입점: 참가 수·기간·보상·[참가하기]
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Challenge } from '../services/challenge-service';
import { colors, fonts, radius } from '@/theme';

interface Props {
  challenge: Challenge;
  joined: boolean;
  onJoin: () => void;
  compact?: boolean; // 홈 캐러셀용
}

export function ChallengeCard({ challenge, joined, onJoin, compact }: Props) {
  const participantCount = challenge.challenge_participants[0]?.count ?? 0;
  const daysLeft = Math.max(
    0,
    Math.ceil((new Date(challenge.ends_at).getTime() - Date.now()) / (24 * 3600 * 1000)),
  );

  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      <Text style={styles.title} numberOfLines={1}>
        {challenge.title}
      </Text>
      {!compact && challenge.description != null && (
        <Text style={styles.description} numberOfLines={2}>
          {challenge.description}
        </Text>
      )}
      <Text style={styles.meta}>
        🐾 {participantCount}마리 참가 · {daysLeft}일 남음 · +{challenge.join_xp} XP
      </Text>
      <Pressable
        style={[styles.joinButton, joined && styles.joinButtonDone]}
        onPress={() => {
          if (joined) {
            Alert.alert('참가 중이에요', '홈에서 챌린지 태그로 인증 게시물을 올려보세요!');
            return;
          }
          onJoin();
        }}
        testID={`challenge-join-${challenge.slug}`}
        accessibilityRole="button"
        accessibilityLabel={joined ? `${challenge.title} 참가 중` : `${challenge.title} 참가하기`}
      >
        <Text style={[styles.joinText, joined && styles.joinTextDone]}>
          {joined ? '참가 중 ✓' : '참가하기'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: 14,
    gap: 6,
  },
  cardCompact: { width: 240, marginRight: 10 },
  title: { fontSize: 15, fontFamily: fonts.bold, color: colors.textPrimary },
  description: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  meta: { fontSize: 11, fontFamily: fonts.regular, color: colors.textSecondary },
  joinButton: {
    marginTop: 4,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  joinButtonDone: { backgroundColor: colors.surfaceGreen },
  joinText: { fontSize: 13, fontFamily: fonts.bold, color: '#ffffff' },
  joinTextDone: { color: colors.primaryDeep },
});
