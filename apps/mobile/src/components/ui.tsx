// 공용 UI 프리미티브 — 2026-08-22 리디자인 시안의 반복 요소
// Card(흰 라운드 카드+그림자) · PillButton(그린/코랄/아웃라인) · Chip · SectionTitle ·
// IconCircle(틴트 원 안 아이콘) · BottomSheet(핸들+라운드 상단 시트) · ScreenHeader(뒤로+제목+액션)
import type { FC, ReactNode } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SvgProps } from 'react-native-svg';

import { IcArrowLeft } from '@/components/icons';
import { colors, fonts, radius, shadow } from '@/theme';

export function Card({
  children,
  style,
  soft,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 크림 톤 카드(시트·강조 박스) */
  soft?: boolean;
  testID?: string;
}) {
  return (
    <View style={[styles.card, soft && styles.cardSoft, style]} testID={testID}>
      {children}
    </View>
  );
}

type Tone = 'primary' | 'coral' | 'outline' | 'soft';

export function PillButton({
  title,
  onPress,
  tone = 'primary',
  disabled,
  testID,
  accessibilityLabel,
  style,
  icon: Icon,
  small,
}: {
  title: string;
  onPress: () => void;
  tone?: Tone;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  icon?: FC<SvgProps>;
  small?: boolean;
}) {
  const textColor =
    tone === 'primary' || tone === 'coral'
      ? '#ffffff'
      : tone === 'outline'
        ? colors.primary
        : colors.primaryDeep;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.pill,
        small && styles.pillSmall,
        tone === 'primary' && styles.pillPrimary,
        tone === 'coral' && styles.pillCoral,
        tone === 'outline' && styles.pillOutline,
        tone === 'soft' && styles.pillSoft,
        disabled && styles.pillDisabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {Icon ? <Icon width={18} height={18} color={textColor} /> : null}
      <Text style={[styles.pillText, small && styles.pillTextSmall, { color: textColor }]}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  tone = 'coral',
  testID,
  accessibilityLabel,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: 'coral' | 'green';
  testID?: string;
  accessibilityLabel?: string;
}) {
  const on = selected === true;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      testID={testID}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected != null ? { selected: on } : undefined}
      style={[
        styles.chip,
        tone === 'coral' && (on ? styles.chipCoralOn : styles.chipCoral),
        tone === 'green' && (on ? styles.chipGreenOn : styles.chipGreen),
      ]}
    >
      <Text
        style={[
          styles.chipText,
          tone === 'coral' && (on ? styles.chipTextOnLight : styles.chipTextCoral),
          tone === 'green' && (on ? styles.chipTextOnLight : styles.chipTextGreen),
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SectionTitle({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <Text style={[styles.sectionTitle, style]}>{children}</Text>;
}

export function IconCircle({
  icon: Icon,
  size = 44,
  tone = 'coral',
  iconSize,
}: {
  icon: FC<SvgProps>;
  size?: number;
  tone?: 'coral' | 'green' | 'neutral';
  iconSize?: number;
}) {
  const bg =
    tone === 'coral' ? colors.coralSoft : tone === 'green' ? colors.surfaceGreen : colors.checkIdle;
  const fg = tone === 'coral' ? colors.coral : tone === 'green' ? colors.primary : colors.textSecondary;
  const s = iconSize ?? Math.round(size * 0.5);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon width={s} height={s} color={fg} />
    </View>
  );
}

/** 하단 시트 — 핸들 + 라운드 상단. 내용은 children. 백드롭 탭으로 닫힌다. */
export function BottomSheet({
  visible,
  onClose,
  children,
  testID,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        {/* accessible=false — 백드롭이 시트 내용을 하나의 접근성 요소로 병합하지 않게 */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} testID={testID}>
          <View style={styles.sheetHandle} />
          {children}
        </View>
      </View>
    </Modal>
  );
}

/** 풀스크린 화면 헤더 — 뒤로(←) · 가운데 제목 · 우측 액션 */
export function ScreenHeader({
  title,
  onBack,
  right,
  backTestID,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
  backTestID?: string;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerSide}>
        {onBack && (
          <Pressable
            onPress={onBack}
            testID={backTestID}
            accessibilityRole="button"
            accessibilityLabel="뒤로"
            hitSlop={10}
          >
            <IcArrowLeft width={24} height={24} color={colors.textPrimary} />
          </Pressable>
        )}
      </View>
      <Text style={styles.headerTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.headerSide, styles.headerRight]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: 16,
    ...shadow.card,
  },
  cardSoft: { backgroundColor: colors.cardSoft },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: radius.pill,
  },
  pillSmall: { paddingVertical: 9, paddingHorizontal: 14 },
  pillPrimary: { backgroundColor: colors.primary },
  pillCoral: { backgroundColor: colors.coral },
  pillOutline: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: 'transparent' },
  pillSoft: { backgroundColor: colors.surfaceGreen },
  pillDisabled: { opacity: 0.55 },
  pressed: { opacity: 0.85 },
  pillText: { fontSize: 15, fontFamily: fonts.bold },
  pillTextSmall: { fontSize: 13 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  chipCoral: { backgroundColor: colors.coralSoft },
  chipCoralOn: { backgroundColor: colors.primary },
  chipGreen: { backgroundColor: colors.surfaceGreen },
  chipGreenOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 13, fontFamily: fonts.medium },
  chipTextCoral: { color: colors.coralText },
  chipTextGreen: { color: colors.primaryDeep },
  chipTextOnLight: { color: '#ffffff' },
  sectionTitle: {
    fontSize: 20,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginTop: 8,
    marginBottom: 12,
  },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(34,48,42,0.35)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.cardSoft,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    ...shadow.float,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.cardBorder,
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerSide: { width: 64, flexDirection: 'row', alignItems: 'center' },
  headerRight: { justifyContent: 'flex-end' },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
});
