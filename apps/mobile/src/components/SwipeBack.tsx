// 왼쪽 가장자리에서 오른쪽으로 스와이프하면 뒤로 — RN Modal 기반 전환 화면용 (2026-08-22 요청)
//
// 네이티브 스택(native-stack)이 없어 iOS의 뒤로 스와이프가 없다. 자식 ScrollView/FlatList는
// 터치가 자기 안에서 시작되면 네이티브 팬 인식기가 먼저 가져가 JS 이동 캡처가 오지 않는다
// (시뮬레이터로 확인: 헤더에선 되고 리스트 위에선 안 됨). 그래서 iOS처럼 **왼쪽 가장자리 스트립**
// (20pt)을 위에 얹어 거기서 시작한 터치를 선점한다. 80pt 이상 끌면 onBack.
import { useRef, type ReactNode } from 'react';
import { PanResponder, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

const EDGE = 20;
const TRIGGER = 80;

export function SwipeBack({
  onBack,
  children,
  style,
}: {
  onBack: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_e, g) => {
        if (g.dx > TRIGGER && Math.abs(g.dy) < 80) onBackRef.current();
      },
    }),
  ).current;
  return (
    <View style={[{ flex: 1 }, style]}>
      {children}
      <View style={styles.edge} {...responder.panHandlers} />
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: EDGE, zIndex: 50 },
});
