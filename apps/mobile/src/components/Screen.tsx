// 화면 루트 래퍼 — 상단 안전영역(노치·상태바) 확보 + 크림 배경 + (선택) 발자국 워터마크.
// 탭 내비게이션이 headerShown:false라 각 화면이 직접 top inset을 처리해야 한다.
import type { ReactNode } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PawBackdrop } from '@/components/PawBackdrop';
import { colors } from '@/theme';

interface Props {
  children: ReactNode;
  style?: ViewStyle;
  /** 하단까지 안전영역이 필요한 화면(모달 등)에서 true */
  withBottom?: boolean;
  /** 발자국 워터마크 — 시안 공통 배경. 지도·영상처럼 꽉 찬 화면은 끈다. */
  backdrop?: boolean;
  /** E2E 선택자 (.maestro/flows) */
  testID?: string;
}

export function Screen({ children, style, withBottom = false, backdrop = true, testID }: Props) {
  return (
    <SafeAreaView
      edges={withBottom ? ['top', 'bottom'] : ['top']}
      style={[styles.root, style]}
      testID={testID}
    >
      {backdrop && <PawBackdrop />}
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // paddingTop — 안전영역 경계에 콘텐츠가 딱 붙으면 실기기에서 노치·다이내믹
  // 아일랜드에 걸려 보인다(실기 QA 2026-08-21). 전 화면 공통의 숨 쉴 여백.
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: 6 },
});
