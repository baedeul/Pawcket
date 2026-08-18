// Infrastructure: 사진 선택 — 업로드 가능한 형식을 보장하는 단일 통로
//
// 왜 한 곳으로 모으는가: 화면 6곳이 각자 launchImageLibraryAsync를 부르면서 옵션이
// 다섯 갈래로 갈라져 있었고, 그중 하나가 서버가 못 읽는 파일을 올려 보냈다.
// 옵션을 각 화면에 맡기면 같은 일이 또 생긴다.
//
// ★ preferredAssetRepresentationMode: 기본값 Automatic은 iOS가 원본 표현을 그대로 준다 —
//   아이폰 카메라 사진은 HEIC이고, media-ingest가 쓰는 imagescript는 HEIC을 디코드하지
//   못해 400으로 끝난다(실기로 확인: preview에서 사진 업로드가 한 번도 성공한 적 없음).
//   Compatible을 주면 iOS가 고를 때 JPEG으로 변환해 건네준다.
//
// ★ quality를 1로 두지 않는다. 1이면 재압축을 건너뛰어 원본 표현이 그대로 남을 수 있고,
//   10MB 상한(EF)에 걸릴 여지도 커진다.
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
