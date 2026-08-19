// Infrastructure: 사진 선택 — 업로드 가능한 형식을 보장하는 단일 통로
//
// 왜 한 곳으로 모으는가: 화면 6곳이 각자 launchImageLibraryAsync를 부르면서 옵션이
// 다섯 갈래로 갈라져 있었고, 그중 하나가 서버가 못 읽는 파일을 올려 보냈다.
// 옵션을 각 화면에 맡기면 같은 일이 또 생긴다.
//
// ── iOS가 원본 컨테이너를 그대로 넘기는 경로 (expo-image-picker 17 CHANGELOG) ──
// 17부터 preferredAssetRepresentationMode의 **네이티브 기본값이 `.current`**다
// (ios/ImagePickerOptions.swift:44). `.current`는 "원본 컨테이너/코덱 유지"라서
// 아이폰 사진은 HEIC 그대로 나온다. 게다가 `quality: 1` + `allowsEditing: false` +
// `.current` 세 조건이 모이면 **fast-path**로 빠져 원본 파일을 복사만 한다 —
// 디코드·재인코딩이 아예 일어나지 않는다.
//   ※ 타입 정의의 `@default Automatic` JSDoc은 stale이다. 실제 기본값은 `.current`이고,
//     `.automatic`이 오히려 재인코딩된 출력을 주던 쪽이다(방향이 반대).
//
// media-ingest가 쓰는 imagescript의 Image.decode는 PNG·JPEG·리틀엔디언 TIFF만 받는다.
// HEIC은 'Unsupported image type'으로 튕겨 400이 된다.
//
// 그래서 `Compatible`을 명시한다 — iOS(PHPicker)에게 호환 표현으로 달라고 요청하는
// 것이고, 변환 주체는 expo가 아니라 OS다. quality도 1로 두지 않는다(fast-path 차단).
//
// ※ `square: true`(아바타)는 allowsEditing이 켜져 크롭·재인코딩을 거치므로 애초에
//   원본 컨테이너가 남지 않는다 — 이 경로는 처음부터 영향이 없었다.
import * as ImagePicker from 'expo-image-picker';

export interface PickPhotoOptions {
  /** 아바타처럼 정사각 크롭이 필요한 자리 */
  square?: boolean;
}

/** 선택한 사진의 로컬 URI. 사용자가 취소하면 null. */
export async function pickPhoto(options: PickPhotoOptions = {}): Promise<string | null> {
  // 사진 권한은 이 시점에 요청된다 (PRD §8.4 — 앱 실행 직후 일괄 요청 금지)
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.9,
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    ...(options.square ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}),
  });
  if (result.canceled || !result.assets[0]) return null;
  return result.assets[0].uri;
}
