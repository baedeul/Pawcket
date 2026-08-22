// Presentation: 발자국 워터마크 — 리디자인 시안 공통 배경 (크림 위 연한 발자국 3~4개)
// 터치를 가로채지 않도록 pointerEvents="none", 색은 텍스트 톤을 아주 옅게.
import { StyleSheet, View } from 'react-native';

import { IcPaw } from '@/components/icons';
import { colors } from '@/theme';

const PAWS = [
  { top: 40, right: -28, size: 150, rotate: '18deg' },
  { top: 300, right: 12, size: 64, rotate: '-12deg' },
  { bottom: 200, left: -40, size: 130, rotate: '28deg' },
  { bottom: 60, left: 30, size: 56, rotate: '-20deg' },
] as const;

export function PawBackdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {PAWS.map((p, i) => (
        <View
          key={i}
          style={[
            styles.paw,
            'top' in p ? { top: p.top } : { bottom: p.bottom },
            'right' in p ? { right: p.right } : { left: p.left },
            { transform: [{ rotate: p.rotate }] },
          ]}
        >
          <IcPaw width={p.size} height={p.size} color={colors.textPrimary} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  paw: { position: 'absolute', opacity: 0.045 },
});
