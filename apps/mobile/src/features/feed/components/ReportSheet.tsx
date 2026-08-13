// Presentation: 신고 사유 선택 시트 (PRD 17.1, Design §3.2)
//
// 네이티브 Alert로는 사유 10종 + 차단 + 취소를 담을 수 없다 —
// iOS는 버튼이 세로로 쌓여 목록이 잘리고, Android는 3버튼 제한이 있다.
// 그래서 전용 모달로 분리했다. 화면은 REPORT_REASONS만 순회하므로
// 도메인에 사유가 추가되면 UI에 자동으로 따라 붙는다.
import { Modal, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import type { Post } from '../services/feed-service';
import {
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  REPORT_TIER,
  TIER_SLA_HOURS,
  type ReportReason,
} from '@/domain/report-tiers';
import { Screen } from '@/components/Screen';
import { colors, fonts, radius } from '@/theme';

interface Props {
  /** 게시물 신고 진입 (기존 경로). 펫 프로필 등 다른 대상은 visible로 연다 */
  post?: Post | null;
  /** post 없이 여는 경우(펫 프로필 신고 — Act-1) */
  visible?: boolean;
  onClose: () => void;
  onSelect: (reason: ReportReason) => void;
  /** 없으면 차단 행을 숨긴다 */
  onBlockAuthor?: () => void;
}

/** 가장 급한 티어는 목록 상단에 모아 두고, 처리 속도를 함께 알려 준다 */
const URGENT_TIER = 'T1';

export function ReportSheet({ post, visible, onClose, onSelect, onBlockAuthor }: Props) {
  const isOpen = visible ?? post != null;
  const urgent = REPORT_REASONS.filter((r) => REPORT_TIER[r] === URGENT_TIER);
  const rest = REPORT_REASONS.filter((r) => REPORT_TIER[r] !== URGENT_TIER);

  return (
    <Modal visible={isOpen} animationType="slide" onRequestClose={onClose}>
      <Screen withBottom testID="report-sheet">
        <ScrollView contentContainerStyle={styles.container}>
          <Text style={styles.title}>신고 사유를 선택해 주세요</Text>
          <Text style={styles.subtitle}>
            접수된 신고는 사유에 따라 우선순위를 두고 확인해요. 허위 신고는 제재될 수 있어요.
          </Text>

          <Text style={styles.groupLabel}>
            동물의 안전이 걸린 신고 · {TIER_SLA_HOURS[URGENT_TIER]}시간 내 확인
          </Text>
          {urgent.map((reason) => (
            <ReasonRow key={reason} reason={reason} urgent onPress={() => onSelect(reason)} />
          ))}

          <Text style={styles.groupLabel}>그 밖의 사유</Text>
          {rest.map((reason) => (
            <ReasonRow key={reason} reason={reason} onPress={() => onSelect(reason)} />
          ))}

          {onBlockAuthor != null && post?.actor_user_id != null && (
            <Pressable
              style={styles.blockRow}
              onPress={onBlockAuthor}
              testID="report-block-author"
              accessibilityRole="button"
              accessibilityLabel="이 사용자 차단"
            >
              <Text style={styles.blockText}>이 사용자 차단</Text>
            </Pressable>
          )}

          <Pressable
            style={styles.cancelRow}
            onPress={onClose}
            testID="report-cancel"
            accessibilityRole="button"
            accessibilityLabel="신고 취소"
          >
            <Text style={styles.cancelText}>취소</Text>
          </Pressable>
        </ScrollView>
      </Screen>
    </Modal>
  );
}

function ReasonRow({
  reason,
  urgent,
  onPress,
}: {
  reason: ReportReason;
  urgent?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.row, urgent && styles.rowUrgent]}
      onPress={onPress}
      testID={`report-reason-${reason}`}
      accessibilityRole="button"
      accessibilityLabel={REPORT_REASON_LABELS[reason]}
    >
      <Text style={styles.rowText}>{REPORT_REASON_LABELS[reason]}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 40 },
  title: { fontSize: 20, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 8 },
  subtitle: {
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: 6,
    lineHeight: 20,
  },
  groupLabel: {
    fontSize: 12,
    fontFamily: fonts.medium,
    color: colors.textDisabled,
    marginTop: 22,
    marginBottom: 8,
  },
  row: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  rowUrgent: { borderColor: colors.primary, backgroundColor: colors.surfaceGreen },
  rowText: { fontSize: 15, fontFamily: fonts.medium, color: colors.textPrimary },
  blockRow: { paddingVertical: 14, marginTop: 20, alignItems: 'center' },
  blockText: { fontSize: 15, fontFamily: fonts.medium, color: '#c0392b' },
  cancelRow: { paddingVertical: 14, alignItems: 'center' },
  cancelText: { fontSize: 15, fontFamily: fonts.regular, color: colors.textSecondary },
});
