// Presentation: 숏폼 작성 3단계(갤러리 선택 → 편집 → 업로드 시트)를 한 덩어리로.
// 홈 FAB(FeedScreen)과 숏폼 탭(ShortsScreen)이 같은 흐름을 반복하지 않도록 훅 + 렌더 한 쌍.
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import { ShortEditorScreen, type ShortSource } from './ShortEditorScreen';
import { ShortUploadSheet } from './ShortUploadSheet';
import type { ShortDraft } from '@/domain/video-trim';
import { probeDurationMs } from '@/lib/video-edit';
import { useActivePet } from '@/features/pets/active-pet-context';

export interface ShortComposeState {
  open: () => Promise<void>;
  source: ShortSource | null;
  draft: ShortDraft | null;
  setSource: (s: ShortSource | null) => void;
  setDraft: (d: ShortDraft | null) => void;
}

export function useShortCompose(): ShortComposeState {
  const { activePetId } = useActivePet();
  const [source, setSource] = useState<ShortSource | null>(null);
  const [draft, setDraft] = useState<ShortDraft | null>(null);

  const open = useCallback(async () => {
    if (!activePetId) {
      Alert.alert('반려동물을 먼저 등록해 주세요', '숏폼은 내 펫 명의로 올라가요.');
      return;
    }
    // videoMaxDuration은 두지 않는다 — 긴 원본도 골라 편집 화면에서 60초로 자른다
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    let durationMs = asset.duration ?? 0;
    if (durationMs <= 0) {
      try {
        durationMs = await probeDurationMs(asset.uri);
      } catch {
        Alert.alert('영상을 읽지 못했어요', '다른 영상으로 시도해 주세요.');
        return;
      }
    }
    setSource({ uri: asset.uri, durationMs });
  }, [activePetId]);

  return { open, source, draft, setSource, setDraft };
}

export function ShortComposeFlow({ state, onUploaded }: { state: ShortComposeState; onUploaded: () => void }) {
  return (
    <>
      <ShortEditorScreen
        source={state.source}
        onClose={() => state.setSource(null)}
        onNext={(d) => {
          state.setSource(null);
          // 편집 Modal이 닫힌 직후 시트 Modal을 열면 iOS 접근성 트리가 빈다 — 순서형 Modal 규약
          setTimeout(() => state.setDraft(d), 250);
        }}
      />
      <ShortUploadSheet
        draft={state.draft}
        onClose={() => state.setDraft(null)}
        onUploaded={() => {
          state.setDraft(null);
          onUploaded();
        }}
      />
    </>
  );
}
