// Presentation: 챌린지 상세 (시안 01) — 히어로 카드 · 참가자 · 진행 필 · 오늘의 인증 2타일 · 보상 · 인증하기 · 규칙
// 인증은 작성 플로우(편집 화면, 챌린지 연결 프리셋)로 넘긴다 — 서버 계약(participation 필요)은 거기서 지켜진다.
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Challenge } from '../services/challenge-service';
import { Screen } from '@/components/Screen';
import { SwipeBack } from '@/components/SwipeBack';
import { PillButton, ScreenHeader } from '@/components/ui';
import { IcCamera, IcCheck, IcPaw, IcPencil } from '@/components/icons';
import { colors, fonts, radius, shadow } from '@/theme';

interface Props {
  challenge: Challenge | null;
  joined: boolean;
  onJoin: (challenge: Challenge) => void;
  onClose: () => void;
  /** 인증 — 'photo'면 사진부터, 'text'면 글만. 호출부가 편집 화면을 연다. */
  onCheckIn: (challenge: Challenge, mode: 'photo' | 'text') => void;
}

export function ChallengeDetailModal({ challenge, joined, onJoin, onClose, onCheckIn }: Props) {
  if (!challenge) return <Modal visible={false} />;
  const participantCount = challenge.challenge_participants[0]?.count ?? 0;
  const daysLeft = Math.max(0, Math.ceil((new Date(challenge.ends_at).getTime() - Date.now()) / (24 * 3600 * 1000)));
  const requireJoin = (mode: 'photo' | 'text') => {
    if (!joined) {
      Alert.alert('먼저 참가해 주세요', '참가한 챌린지만 인증할 수 있어요.', [
        { text: '취소', style: 'cancel' },
        { text: '참가하기', onPress: () => onJoin(challenge) },
      ]);
      return;
    }
    onCheckIn(challenge, mode);
  };
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SwipeBack onBack={onClose}>
      <Screen withBottom testID="challenge-detail">
        <ScreenHeader title={challenge.title} onBack={onClose} backTestID="challenge-detail-back" />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.hero}>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>{daysLeft}일 남음</Text>
            </View>
            <Text style={styles.heroEmoji}>🐕‍🦺</Text>
            <View style={styles.avatars}>
              {Array.from({ length: Math.min(5, Math.max(1, participantCount)) }).map((_, i) => (
                <View key={i} style={[styles.avatarDot, { marginLeft: i === 0 ? 0 : -10 }]}>
                  <IcPaw width={18} height={18} color={colors.coral} />
                </View>
              ))}
            </View>
            <View style={styles.progressPill}>
              <IcPaw width={18} height={18} color="#ffffff" />
              <Text style={styles.progressText}>
                {joined ? '참가 중' : '미참가'} · 함께 {participantCount}마리
              </Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>오늘의 인증</Text>
          <View style={styles.tiles}>
            <Pressable style={[styles.tile, styles.tileSoft]} onPress={() => requireJoin('photo')} accessibilityRole="button" accessibilityLabel="사진으로 인증" testID="challenge-checkin-photo">
              <View style={styles.tileCheck}><IcCheck width={14} height={14} color={colors.textDisabled} /></View>
              <IcCamera width={40} height={40} color={colors.textSecondary} />
              <Text style={styles.tileLabel}>사진으로 인증</Text>
            </Pressable>
            <Pressable style={styles.tile} onPress={() => requireJoin('text')} accessibilityRole="button" accessibilityLabel="기록으로 인증" testID="challenge-checkin-text">
              <View style={styles.tileCheck}><IcCheck width={14} height={14} color={colors.textDisabled} /></View>
              <IcPencil width={40} height={40} color={colors.coral} />
              <Text style={styles.tileLabel}>기록으로 인증</Text>
            </Pressable>
          </View>

          <Text style={styles.reward}>
            ⭐ 매일 +{challenge.join_xp} XP{challenge.badge_code ? ' · 🏅 완주 배지' : ''}
          </Text>

          {joined ? (
            <PillButton title="오늘의 인증하기" onPress={() => requireJoin('photo')} testID="challenge-checkin" />
          ) : (
            <PillButton title="참가하기" onPress={() => onJoin(challenge)} testID="challenge-detail-join" />
          )}
          <Pressable
            onPress={() => Alert.alert('챌린지 규칙', challenge.description ?? '매일 인증 게시물을 올리면 XP가 쌓여요.')}
            accessibilityRole="button"
            style={styles.rules}
          >
            <Text style={styles.rulesText}>챌린지 규칙 보기</Text>
          </Pressable>
        </ScrollView>
      </Screen>
      </SwipeBack>
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40, gap: 14 },
  hero: {
    borderRadius: radius.cardLg,
    backgroundColor: colors.primaryDeep,
    padding: 20,
    alignItems: 'center',
    overflow: 'visible',
    ...shadow.card,
  },
  heroBadge: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  heroBadgeText: { color: '#ffffff', fontSize: 13, fontFamily: fonts.bold },
  heroEmoji: { fontSize: 96, marginVertical: 10 },
  avatars: { flexDirection: 'row', marginBottom: 18 },
  avatarDot: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.primaryDeep, alignItems: 'center', justifyContent: 'center' },
  progressPill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.coral, borderRadius: radius.pill, paddingHorizontal: 20, paddingVertical: 12, marginBottom: -36, ...shadow.float },
  progressText: { color: '#ffffff', fontSize: 16, fontFamily: fonts.bold },
  sectionTitle: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 34 },
  tiles: { flexDirection: 'row', gap: 12 },
  tile: { flex: 1, aspectRatio: 1.05, borderRadius: radius.cardLg, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', gap: 12, ...shadow.card },
  tileSoft: { backgroundColor: colors.checkIdle },
  tileCheck: { position: 'absolute', right: 12, top: 12, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.cardBorder, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontSize: 15, fontFamily: fonts.bold, color: colors.textPrimary },
  reward: { textAlign: 'center', fontSize: 15, fontFamily: fonts.medium, color: colors.textPrimary, marginTop: 6 },
  rules: { alignSelf: 'center', paddingVertical: 8 },
  rulesText: { fontSize: 14, fontFamily: fonts.medium, color: colors.textSecondary, textDecorationLine: 'underline' },
});
