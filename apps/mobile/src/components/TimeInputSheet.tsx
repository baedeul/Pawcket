// Presentation: 시각(HH:MM) 입력 시트 — Alert.prompt는 iOS 전용이라 Android에서 아무것도 뜨지 않았다 (외부 점검 #19)
// 시·분을 칩으로 고른다. 자유 입력이 없으니 형식 검증이 필요 없다.
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PillButton } from './ui';
import { colors, fonts, radius } from '@/theme';

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = [0, 10, 20, 30, 40, 50];
const pad = (n: number) => String(n).padStart(2, '0');

/** 'HH:MM' → [h, m]. 형식이 아니면 기본 18:00 */
function parse(value: string | null): [number, number] {
  const m = value?.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return [18, 0];
  const h = Math.min(23, Number(m[1]));
  const min = Number(m[2]);
  return [h, MINUTES.includes(min) ? min : Math.floor(min / 10) * 10];
}

export function TimeInputSheet({
  visible,
  title,
  description,
  initial,
  clearLabel,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  title: string;
  description?: string;
  /** 'HH:MM' 또는 null */
  initial: string | null;
  /** 있으면 "해제" 버튼을 보여주고 onSubmit(null)로 알린다 */
  clearLabel?: string;
  onSubmit: (value: string | null) => void;
  onClose: () => void;
}) {
  const [hour, setHour] = useState(18);
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    if (visible) {
      const [h, m] = parse(initial);
      setHour(h);
      setMinute(m);
    }
  }, [visible, initial]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessible={false}>
        <Pressable style={styles.sheet} onPress={() => {}} testID="time-sheet" accessible={false}>
          <Text style={styles.title}>{title}</Text>
          {description ? <Text style={styles.desc}>{description}</Text> : null}
          <Text style={styles.preview} accessibilityLabel={`선택한 시각 ${pad(hour)}시 ${pad(minute)}분`}>
            {pad(hour)}:{pad(minute)}
          </Text>
          <Text style={styles.rowLabel}>시</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {HOURS.map((h) => (
              <Chip key={h} label={pad(h)} selected={h === hour} onPress={() => setHour(h)} testID={`time-sheet-hour-${h}`} />
            ))}
          </ScrollView>
          <Text style={styles.rowLabel}>분</Text>
          <View style={[styles.chips, styles.chipsWrap]}>
            {MINUTES.map((m) => (
              <Chip key={m} label={pad(m)} selected={m === minute} onPress={() => setMinute(m)} testID={`time-sheet-minute-${m}`} />
            ))}
          </View>
          <View style={styles.actions}>
            {clearLabel ? (
              <PillButton title={clearLabel} tone="outline" onPress={() => onSubmit(null)} testID="time-sheet-clear" small />
            ) : null}
            <PillButton title="저장" onPress={() => onSubmit(`${pad(hour)}:${pad(minute)}`)} testID="time-sheet-save" small />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Chip({ label, selected, onPress, testID }: { label: string; selected: boolean; onPress: () => void; testID: string }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      testID={testID}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.cardLg, borderTopRightRadius: radius.cardLg, padding: 20, paddingBottom: 32 },
  title: { fontFamily: fonts.bold, fontSize: 18, color: colors.textPrimary },
  desc: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  preview: { fontFamily: fonts.bold, fontSize: 36, color: colors.primaryDeep, textAlign: 'center', marginVertical: 12 },
  rowLabel: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary, marginTop: 8, marginBottom: 6 },
  chips: { flexDirection: 'row', gap: 8 },
  chipsWrap: { flexWrap: 'wrap' },
  chip: { minWidth: 44, height: 44, paddingHorizontal: 12, borderRadius: 22, backgroundColor: colors.checkIdle, alignItems: 'center', justifyContent: 'center' },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { fontFamily: fonts.medium, fontSize: 15, color: colors.textPrimary },
  chipTextSelected: { color: '#ffffff' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 20 },
});
