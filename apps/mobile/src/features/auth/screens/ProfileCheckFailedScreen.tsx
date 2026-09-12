// Presentation: 세션은 있는데 프로필 확인이 실패했을 때 (외부 점검 #14/#15)
//
// 예전엔 hasProfile 오류를 false로 접어 기존 회원을 가입 화면으로 보냈다. 확인 실패는
// "미가입"이 아니므로 여기서 멈추고 재시도한다 — 자동(5초 간격) + 수동 버튼.
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { PillButton } from '@/components/ui';
import { colors, fonts } from '@/theme';

const AUTO_RETRY_MS = 5_000;

export function ProfileCheckFailedScreen({ onRetry }: { onRetry: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onRetry, AUTO_RETRY_MS);
    return () => clearTimeout(timer);
  }, [onRetry]);

  return (
    <Screen testID="profile-check-failed">
      <View style={styles.body}>
        <Text style={styles.title}>연결을 확인해 주세요</Text>
        <Text style={styles.subtitle}>
          계정 정보를 불러오지 못했어요.{'\n'}네트워크 상태를 확인한 뒤 다시 시도해 주세요.
        </Text>
        <PillButton
          title="다시 시도"
          onPress={onRetry}
          testID="profile-check-retry"
          accessibilityLabel="계정 정보 다시 불러오기"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32, gap: 12 },
  title: { fontFamily: fonts.bold, fontSize: 20, color: colors.textPrimary },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 12,
  },
});
