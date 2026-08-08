// Presentation: 동의 관리 (PRD 7.5 '알림·개인정보 설정', Design §5.1 A-4)
// 필수 동의(tos·privacy)는 철회 불가 — 철회는 계정 삭제 경유 안내.
import { Alert, Button, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import {
  REQUIRED_CONSENTS,
  settingsService,
  type ConsentType,
} from '../services/settings-service';
import { Screen } from '@/components/Screen';
import { colors, fonts, radius } from '@/theme';

const CONSENT_LABELS: Record<ConsentType, string> = {
  tos: '서비스 이용약관 (필수)',
  privacy: '개인정보 수집·이용 (필수)',
  location: '개인위치정보 수집·이용',
  location_third_party: '위치정보 제3자 제공 (돌봄팀)',
  media_ai_analysis: '사진·영상의 서버 전송 및 AI 분석',
  marketing: '마케팅 정보 수신',
};

export function ConsentSettingsScreen({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();

  const consentsQuery = useQuery({
    queryKey: ['consents'],
    queryFn: async () => {
      const result = await settingsService.listConsents();
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
  });

  const grantedMap = new Map(
    (consentsQuery.data ?? []).map((c) => [c.consent_type, c.granted]),
  );

  const toggle = async (type: ConsentType, next: boolean) => {
    const result = await settingsService.setConsent(type, next);
    if (!result.ok) Alert.alert('변경할 수 없어요', result.error.message);
    queryClient.invalidateQueries({ queryKey: ['consents'] });
  };

  // 위치 계열은 게이트 3(돌봄) 개방 시 수집 — 그 전에는 미표시 (PRD 8.3)
  const visibleTypes = (Object.keys(CONSENT_LABELS) as ConsentType[]).filter(
    (t) => t !== 'location' && t !== 'location_third_party',
  );

  return (
    <Screen withBottom>
      <ScrollView contentContainerStyle={styles.container} testID="consent-settings">
        <Text style={styles.title}>동의 관리</Text>
      <Text style={styles.subtitle}>
        선택 동의는 언제든 바꿀 수 있어요. 변경 이력은 안전하게 보관돼요.
      </Text>

      {visibleTypes.map((type) => {
        const required = REQUIRED_CONSENTS.has(type);
        return (
          <View key={type} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{CONSENT_LABELS[type]}</Text>
              {required && (
                <Text style={styles.rowHint}>철회하려면 계정 삭제가 필요해요</Text>
              )}
            </View>
            <Switch
              value={grantedMap.get(type) ?? false}
              disabled={required}
              onValueChange={(next) => void toggle(type, next)}
              testID={`consent-switch-${type}`}
              accessibilityLabel={CONSENT_LABELS[type]}
            />
          </View>
        );
      })}

        <View style={styles.footer}>
          <Button testID="consent-close" title="닫기" onPress={onClose} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, backgroundColor: colors.bg, flexGrow: 1 },
  title: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 8 },
  subtitle: {
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: 6,
    marginBottom: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: 14,
    marginBottom: 8,
    gap: 12,
  },
  rowLabel: { fontSize: 14, fontFamily: fonts.medium, color: colors.textPrimary },
  rowHint: { fontSize: 11, fontFamily: fonts.regular, color: colors.textDisabled, marginTop: 2 },
  footer: { marginTop: 16 },
});
