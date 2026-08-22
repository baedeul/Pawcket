// Presentation: 챌린지 카드 — 홈 캐러셀·검색 공용 (PRD v2.0 §7.1, 2026-08-22 리디자인)
// 시안: 코랄 틴트 발자국 원 + 제목 + "👟 N마리 참가 · N일 남음 · +10 XP"(XP 코랄) +
// 기간 진행바(발자국 마커) + 전폭 그린 버튼 [참가하기 / 참가 중 ✓]
import { Alert, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Challenge } from '../services/challenge-service';
import { IcPaw } from '@/components/icons';
import { colors, fonts, radius, shadow } from '@/theme';

interface Props {
  challenge: Challenge;
  joined: boolean;
  onJoin: () => void;
  /** 캐러셀용 고정 폭 */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  /** 카드 본문 탭 → 챌린지 상세 */
  onPress?: () => void;
}

/** 기간 진행률 — 시작~종료 중 지난 비율. 참가 진행(개인)은 서버에 없어 기간으로 보여준다. */
function periodProgress(startsAt: string, endsAt: string): number {
  const s = new Date(startsAt).getTime();
  const e = new Date(endsAt).getTime();
  if (!(e > s)) return 0;
  return Math.min(1, Math.max(0, (Date.now() - s) / (e - s)));
}

export function ChallengeCard({ challenge, joined, onJoin, compact, style, onPress }: Props) {
  const participantCount = challenge.challenge_participants[0]?.count ?? 0;
  const daysLeft = Math.max(
    0,
    Math.ceil((new Date(challenge.ends_at).getTime() - Date.now()) / (24 * 3600 * 1000)),
  );
  const progress = periodProgress(challenge.starts_at, challenge.ends_at);

  return (
    <View style={[styles.card, compact && styles.cardCompact, style]}>
      <Pressable style={styles.top} onPress={onPress} disabled={!onPress} accessible={false}>
        <View style={styles.pawCircle}>
          <IcPaw width={34} height={34} color={colors.coral} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {challenge.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            👟 {participantCount}마리 참가 · {daysLeft}일 남음 ·{' '}
            <Text style={styles.metaXp}>+{challenge.join_xp} XP</Text>
          </Text>
          <View style={styles.progressRow}>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
            <IcPaw width={16} height={16} color={colors.coral} />
            <IcPaw width={16} height={16} color={colors.cardBorder} />
          </View>
        </View>
      </Pressable>
      <Pressable
        style={[styles.joinButton, joined && styles.joinButtonDone]}
        onPress={() => {
          if (joined) {
            Alert.alert('참가 중이에요', '홈의 + 버튼으로 챌린지 인증 게시물을 올려보세요!');
            return;
          }
          onJoin();
        }}
        testID={`challenge-join-${challenge.slug}`}
        accessibilityRole="button"
        accessibilityLabel={joined ? `${challenge.title} 참가 중` : `${challenge.title} 참가하기`}
      >
        <Text style={styles.joinText}>{joined ? '참가 중 ✓' : '참가하기'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: 16,
    gap: 14,
    ...shadow.card,
  },
  cardCompact: { width: 330, marginRight: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pawCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.coralSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 18, fontFamily: fonts.bold, color: colors.textPrimary },
  meta: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  metaXp: { color: colors.coral, fontFamily: fonts.medium },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.progressTrack, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.coral, borderRadius: 3 },
  joinButton: {
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  joinButtonDone: { backgroundColor: colors.primaryDeep },
  joinText: { fontSize: 15, fontFamily: fonts.bold, color: '#ffffff' },
});
