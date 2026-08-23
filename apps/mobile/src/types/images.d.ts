// 비트맵 에셋 import 타입 — Metro는 require 번호(ImageSource)로 해석한다
declare module '*.png' {
  import type { ImageSourcePropType } from 'react-native';
  const src: ImageSourcePropType;
  export default src;
}
