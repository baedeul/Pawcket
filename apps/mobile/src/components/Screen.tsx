// 화면 루트 래퍼 — 상단 안전영역(노치·상태바) 확보 + 크림 배경 + (선택) 발자국 워터마크.
// 탭 내비게이션이 headerShown:false라 각 화면이 직접 top inset을 처리해야 한다.
//
// SafeAreaView(네이티브)가 아니라 useSafeAreaInsets 값으로 패딩을 준다 — RN Modal 안에서는
// SafeAreaView가 인셋을 못 받아 헤더가 상태바 밑에 깔렸다(실기 "노치 겹침" + E2E 흐름 08·09의
// 헤더 탭이 상태바에 떨어져 무효). 인셋 숫자는 루트 SafeAreaProvider에서 컨텍스트로 내려와
// 모달 서브트리에서도 유효하다.
import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.root,
        // +6 — 안전영역 경계에 콘텐츠가 딱 붙으면 노치·다이내믹 아일랜드에 걸려 보인다(실기 QA)
        { paddingTop: insets.top + 6, paddingBottom: withBottom ? insets.bottom : 0 },
        style,
      ]}
      testID={testID}
    >
      {backdrop && <PawBackdrop />}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});
