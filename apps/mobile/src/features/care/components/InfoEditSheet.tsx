// Presentation: 길동물 정보 수정 제안 시트 (Design §4 components, PRD v2.1 §10.6)
//
// Alert.prompt를 쓰던 자리다. iOS 전용 API라 Android에서는 시트가 아예 열리지 않아
// 정보 수정이 통째로 없는 기능이 된다(플랫폼별로 조용히 갈라지는 종류의 결함이다).
//
// 여기서 값을 고쳐도 프로필은 바뀌지 않는다 — 제안일 뿐이고, 반영은 다른 발견자의
// 확인을 거친다. 문구가 그 사실을 먼저 말한다.
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, fonts, radius } from '@/theme';

interface Props {
  visible: boolean;
  fieldLabel: string;
  currentValue: string | null;
  onCancel: () => void;
  onSubmit: (value: string) => void;
  /** 설명 문구 — 기본은 Wiki 제안(승인 필요). 별명처럼 즉시 반영되는 자리는 바꿔 쓴다. */
  sub?: string;
  /** 있으면 "지우기" 버튼이 뜬다 — 별명 해제처럼 값 자체를 없애는 자리용 */
  onClear?: () => void;
  /** 확인 버튼 문구 — 기본 "제안하기"(Wiki). 즉시 반영 자리는 "저장"으로. */
  submitLabel?: string;
}

export function InfoEditSheet({ visible, fieldLabel, currentValue, onCancel, onSubmit, sub, onClear, submitLabel }: Props) {
  const [value, setValue] = useState('');

  // 시트를 다시 열 때 이전 입력이 남아 있으면 다른 필드의 값을 제안하게 된다
  useEffect(() => {
    if (visible) setValue('');
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        {/* 시트 밖을 눌러 닫는 영역. accessible=false가 없으면 iOS가 시트 내용을
            이 Pressable의 라벨로 병합해 보조기술에서 통째로 사라진다(기존 결함 재발 방지). */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessible={false} />
        <View style={styles.sheet} testID="info-edit-sheet">
          <Text style={styles.title}>{fieldLabel} 수정 제안</Text>
          <Text style={styles.sub}>
            {sub ?? '바로 바뀌지 않아요. 다른 발견자가 확인하면 반영돼요.'}
          </Text>
          <TextInput
            style={styles.input}
            value={value}
            onChangeText={setValue}
            // 현재 값은 채우지 않고 placeholder로만 보여준다. 채워 두면 "고쳐 쓰기"가
            // 되어 지우는 수고가 생기고, 손대지 않은 채 제안하면 같은 값을 제안하게 된다.
            // 이 자리에서 하는 일은 새 값을 적는 것이다.
            placeholder={currentValue ?? '모름'}
            testID="info-edit-input"
            autoFocus
          />
          <View style={styles.row}>
            {onClear && currentValue != null && (
              <Pressable
                onPress={onClear}
                testID="info-edit-clear"
                style={styles.clearSlot}
              >
                <Text style={styles.clear}>지우기</Text>
              </Pressable>
            )}
            <Pressable onPress={onCancel} testID="info-edit-cancel">
              <Text style={styles.cancel}>취소</Text>
            </Pressable>
            <Pressable
              onPress={() => onSubmit(value.trim())}
              // 같은 값을 제안하면 다른 사람이 확인할 것이 없다
              disabled={!value.trim() || value.trim() === (currentValue ?? '')}
              testID="info-edit-submit"
            >
              <Text style={[styles.submit, !value.trim() && styles.submitOff]}>{submitLabel ?? '제안하기'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 20,
    gap: 10,
  },
  title: { fontSize: 17, fontFamily: fonts.bold, color: colors.textPrimary },
  sub: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },
  input: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20, marginTop: 4 },
  cancel: { fontSize: 15, fontFamily: fonts.medium, color: colors.textSecondary },
  clearSlot: { marginRight: 'auto' },
  clear: { fontSize: 15, fontFamily: fonts.medium, color: colors.textSecondary },
  submit: { fontSize: 15, fontFamily: fonts.bold, color: colors.primary },
  submitOff: { color: colors.textSecondary },
});
