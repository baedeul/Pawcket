// 왼쪽 가장자리에서 오른쪽으로 스와이프하면 뒤로 — RN Modal 기반 전환 화면용 (2026-08-22 요청)
//
// 네이티브 스택(native-stack)이 없어 iOS의 뒤로 스와이프가 없다. 가장자리 28pt 안에서 시작한
// 가로 제스처만 잡아(capture) 자식 스크롤뷰·가로 리스트와 충돌하지 않게 한다. 80pt 이상 끌면 onBack.
import { useRef, type ReactNode } from 'react';
import { PanResponder, View, type StyleProp, type ViewStyle } from 'react-native';

const EDGE = 28;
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
      onMoveShouldSetPanResponderCapture: (e, g) => {
        const startX = e.nativeEvent.pageX - g.dx;
        return startX <= EDGE && g.dx > 12 && Math.abs(g.dy) < Math.abs(g.dx);
      },
      onPanResponderRelease: (_e, g) => {
        if (g.dx > TRIGGER && Math.abs(g.dy) < 80) onBackRef.current();
      },
      onPanResponderTerminationRequest: () => true,
    }),
  ).current;
  return (
    <View style={[{ flex: 1 }, style]} {...responder.panHandlers}>
      {children}
    </View>
  );
}
