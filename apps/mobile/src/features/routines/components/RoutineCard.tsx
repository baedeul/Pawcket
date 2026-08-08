// Presentation: 루틴 카드 (Design §9.2 — TodayScreen에서 분리, Act-5)
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Routine } from '../services/routine-service';
import { colors, fonts, radius } from '@/theme';

interface Props {
  routine: Routine;
  isDone: boolean;
  timeLabel: string | null;
  onPress: () => void;
  /** E2E 선택자 (.maestro/flows). 완료 여부는 accessibilityState.checked로 읽는다 */
  testID?: string;
}

export function RoutineCard({ routine, isDone, timeLabel, onPress, testID }: Props) {
  return (
    <Pressable
      style={[styles.card, isDone && styles.cardDone]}
      onPress={onPress}
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isDone }}
      accessibilityLabel={routine.label ?? routine.type}
    >
      <View style={[styles.check, isDone && styles.checkDone]}>
        <Text style={[styles.checkGlyph, isDone && styles.checkGlyphDone]}>
          {isDone ? '✓' : '○'}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{routine.label ?? routine.type}</Text>
        <Text style={styles.sub}>
          {isDone ? '완료 · 탭해서 취소' : (timeLabel ?? '오늘 중')}
        </Text>
      </View>
      <Text style={isDone ? styles.pointBadge : styles.chevron}>{isDone ? '+10' : '›'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: 12,
    marginBottom: 8,
    gap: 12,
  },
  cardDone: { backgroundColor: colors.cardDone, borderColor: colors.cardDoneBorder },
  check: {
    width: 30,
    height: 30,
    borderRadius: radius.check,
    backgroundColor: colors.checkIdle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDone: { backgroundColor: colors.primary },
  checkGlyph: { color: colors.textDisabled, fontSize: 15 },
  checkGlyphDone: { color: '#ffffff' },
  label: { fontSize: 15, fontFamily: fonts.medium, color: colors.textPrimary },
  sub: { fontSize: 11, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  pointBadge: { color: colors.primary, fontFamily: fonts.bold, fontSize: 13 },
  chevron: { color: colors.textDisabled, fontSize: 15 },
});
