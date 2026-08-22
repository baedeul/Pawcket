// Presentation: 게시 완료 화면 (시안 10) — 마스코트 + "게시물이 등록되었어요!" + 칩 + 홈으로/게시물 보기
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PillButton } from '@/components/ui';
import { IcPaw } from '@/components/icons';
import { colors, fonts, radius } from '@/theme';

interface Props {
  visible: boolean;
  petName: string | null;
  challengeTitle: string | null;
  isProof: boolean;
  onHome: () => void;
  onViewPost: () => void;
}

export function PublishSuccessScreen({ visible, petName, challengeTitle, isProof, onHome, onViewPost }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onHome}>
      <View style={[styles.root, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]} testID="publish-success">
        <View style={styles.hero}>
          <Text style={styles.confetti}>🎉</Text>
          <View style={styles.mascot}>
            <Text style={styles.mascotEmoji}>🐶</Text>
          </View>
          <View style={styles.pawL}><IcPaw width={26} height={26} color={colors.coral} /></View>
          <View style={styles.pawR}><IcPaw width={22} height={22} color={colors.primary} /></View>
        </View>
        <Text style={styles.title}>게시물이 등록되었어요!</Text>
        <Text style={styles.sub}>{petName ? `${petName}의 오늘을 친구들과 나눴어요` : '오늘을 친구들과 나눴어요'}</Text>
        <View style={styles.chips}>
          <View style={[styles.chip, styles.chipGreen]}>
            <Text style={styles.chipText}>{isProof ? '미션 인증샷 🐾' : '게시 완료 🐾'}</Text>
          </View>
          {challengeTitle && (
            <View style={[styles.chip, styles.chipCoral]}>
              <Text style={styles.chipText}>{challengeTitle} 인증 완료</Text>
            </View>
          )}
        </View>
        <View style={{ flex: 1 }} />
        <View style={styles.buttons}>
          <PillButton title="홈으로" tone="outline" onPress={onHome} style={{ flex: 1 }} testID="publish-home" />
          <PillButton title="게시물 보기" onPress={onViewPost} style={{ flex: 1 }} testID="publish-view" />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24, alignItems: 'center' },
  hero: { width: 220, height: 220, alignItems: 'center', justifyContent: 'center', marginTop: 24 },
  confetti: { position: 'absolute', top: 0, fontSize: 40 },
  mascot: { width: 160, height: 160, borderRadius: 80, backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
  mascotEmoji: { fontSize: 84 },
  pawL: { position: 'absolute', left: 0, top: 60 },
  pawR: { position: 'absolute', right: 8, bottom: 30 },
  title: { fontSize: 28, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 20, textAlign: 'center' },
  sub: { fontSize: 15, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 8, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 22 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill },
  chipGreen: { backgroundColor: colors.primary },
  chipCoral: { backgroundColor: colors.coral },
  chipText: { color: '#ffffff', fontSize: 14, fontFamily: fonts.bold },
  buttons: { flexDirection: 'row', gap: 12, alignSelf: 'stretch' },
});
