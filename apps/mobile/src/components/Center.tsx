// 공용 빈 상태·로딩 표시 (Act-5 — TodayScreen에서 승격)
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/theme';

export function Center({ text }: { text: string }) {
  return (
    <View style={styles.center}>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: colors.bg,
  },
  text: { color: colors.textSecondary, fontFamily: fonts.regular, textAlign: 'center' },
});
