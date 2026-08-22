// Presentation: 작성 소스 선택 시트 (시안 06) — "오늘의 순간을 남겨보세요"
// 타일 3개: 사진 선택 · 동영상 선택 · 기록만 남기기. 홈 코랄 + FAB가 연다.
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet, PillButton } from '@/components/ui';
import { IcImage, IcPaw, IcPencil, IcVideo } from '@/components/icons';
import { colors, fonts, radius } from '@/theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  onPickPhoto: () => void;
  onPickVideo: () => void;
  onTextOnly: () => void;
}

export function MediaSourceSheet({ visible, onClose, onPickPhoto, onPickVideo, onTextOnly }: Props) {
  const tiles = [
    { key: 'photo', label: '사진 선택', icon: IcImage, onPress: onPickPhoto, testID: 'compose-photo' },
    { key: 'video', label: '동영상 선택', icon: IcVideo, onPress: onPickVideo, testID: 'compose-video' },
    { key: 'text', label: '기록만 남기기', icon: IcPencil, onPress: onTextOnly, testID: 'compose-text' },
  ];
  return (
    <BottomSheet visible={visible} onClose={onClose} testID="compose-sheet">
      <Text style={styles.title}>오늘의 순간을 남겨보세요</Text>
      <View style={styles.row}>
        {tiles.map((t) => (
          <Pressable
            key={t.key}
            style={styles.tile}
            onPress={t.onPress}
            testID={t.testID}
            accessibilityRole="button"
            accessibilityLabel={t.label}
          >
            <View style={styles.tileIcon}>
              <t.icon width={34} height={34} color={colors.coral} />
              <View style={styles.tilePaw}>
                <IcPaw width={16} height={16} color={colors.coral} />
              </View>
            </View>
            <Text style={styles.tileLabel}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.hint}>사진·영상의 위치 정보는 올릴 때 지워져요</Text>
      <PillButton title="닫기" onPress={onClose} style={styles.closeBtn} testID="compose-close" />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary, textAlign: 'center', marginBottom: 18 },
  row: { flexDirection: 'row', gap: 12 },
  tile: {
    flex: 1,
    aspectRatio: 0.95,
    borderRadius: radius.cardLg,
    backgroundColor: colors.coralSoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  tileIcon: { position: 'relative' },
  tilePaw: { position: 'absolute', right: -14, top: -10, opacity: 0.7 },
  tileLabel: { fontSize: 15, fontFamily: fonts.bold, color: colors.textPrimary },
  hint: { textAlign: 'center', fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary, marginVertical: 18 },
  closeBtn: { marginTop: 2 },
});
