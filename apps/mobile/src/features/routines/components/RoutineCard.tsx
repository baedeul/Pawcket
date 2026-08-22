// Presentation: 미션 타일 (Design §9.2, 2026-08-22 리디자인 — 2열 그리드)
// 완료 = 민트 카드 + 그린 체크 원, 미완료 = 흰 카드 + 코랄 테두리/링 + "+10".
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Routine } from '../services/routine-service';
import { IcCheck } from '@/components/icons';
import { colors, fonts, radius, shadow } from '@/theme';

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
      style={[styles.tile, isDone ? styles.tileDone : styles.tileTodo]}
      onPress={onPress}
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isDone }}
      accessibilityLabel={routine.label ?? routine.type}
    >
      <View style={styles.top}>
        <View style={[styles.ring, isDone ? styles.ringDone : styles.ringTodo]}>
          {isDone && <IcCheck width={26} height={26} color="#ffffff" />}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label} numberOfLines={1}>
            {routine.label ?? routine.type}
          </Text>
          <Text style={[styles.xp, isDone && styles.xpDone]}>+10</Text>
        </View>
      </View>
      <View style={styles.divider} />
      <Text style={styles.sub} numberOfLines={1}>
        {isDone ? '완료 · 탭해서 취소' : (timeLabel ?? '탭해서 완료')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    borderRadius: radius.cardLg,
    padding: 16,
    gap: 12,
    ...shadow.card,
  },
  tileDone: { backgroundColor: colors.cardDone },
  tileTodo: { backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.coral },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ring: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  ringDone: { backgroundColor: colors.primary },
  ringTodo: { borderWidth: 2.5, borderColor: colors.coral, backgroundColor: colors.card },
  label: { fontSize: 17, fontFamily: fonts.bold, color: colors.textPrimary },
  xp: { fontSize: 15, fontFamily: fonts.bold, color: colors.coral, marginTop: 2 },
  xpDone: { color: colors.primary },
  divider: { height: 1, backgroundColor: 'rgba(34,48,42,0.08)' },
  sub: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, textAlign: 'center' },
});
