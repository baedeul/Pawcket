// Presentation: 돌봄 위치 권한 훅 (PRD v2.1 §8.4·§12.1)
//
// 앱 실행 직후가 아니라 "주변 길동물" 세그먼트에 처음 들어올 때만 요청한다.
// OS 권한 앞에 법정 동의(consents.location)를 먼저 받는다 — 순서가 뒤바뀌면
// 동의 없이 수집한 위치가 된다.
//
// 정확 좌표는 화면에 남기지 않는다: 조회·기록 RPC의 인자로만 넘기고, 서버가 셀로
// 스냅한 값만 되돌려준다.
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import * as Location from 'expo-location';

import { settingsService } from '@/features/settings/services/settings-service';
import type { Coords } from './services/care-service';

export type LocationState =
  | { status: 'idle' }
  | { status: 'requesting' }
  | { status: 'ready'; coords: Coords }
  | { status: 'denied'; reason: 'consent' | 'permission' | 'unavailable' };

async function readCoords(
  setState: (s: LocationState) => void,
): Promise<LocationState> {
  try {
    // Balanced면 충분하다 — 어차피 서버가 300m 격자로 뭉갠다
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const next: LocationState = {
      status: 'ready',
      coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
    };
    setState(next);
    return next;
  } catch {
    const next: LocationState = { status: 'denied', reason: 'unavailable' };
    setState(next);
    return next;
  }
}

export function useCareLocation() {
  const [state, setState] = useState<LocationState>({ status: 'idle' });

  /** 사전 설명 → 법정 동의 → OS 권한 → 좌표. 어느 단계든 거절하면 denied로 끝난다. */
  const request = useCallback(async (): Promise<LocationState> => {
    setState({ status: 'requesting' });

    // 이미 동의하고 권한도 준 사용자에게 다시 묻지 않는다 — 훅 상태는 화면을 다시
    // 열 때마다 idle로 돌아가므로, 되묻지 않으려면 저장된 값을 확인해야 한다.
    const granted = await Location.getForegroundPermissionsAsync();
    if (granted.status === Location.PermissionStatus.GRANTED) {
      const consents = await settingsService.listConsents();
      if (consents.ok && consents.value.some((c) => c.consent_type === 'location' && c.granted)) {
        return await readCoords(setState);
      }
    }

    const consented = await new Promise<boolean>((resolve) => {
      Alert.alert(
        '주변 길동물을 찾을까요?',
        '가까운 아이를 보여주고 목격 위치를 기록하는 데만 위치를 사용해요.\n' +
          '정확한 위치는 누구에게도 공개되지 않고, 지도에는 대략적인 범위만 표시돼요.',
        [
          { text: '나중에', style: 'cancel', onPress: () => resolve(false) },
          { text: '동의하고 계속', onPress: () => resolve(true) },
        ],
      );
    });
    if (!consented) {
      const next: LocationState = { status: 'denied', reason: 'consent' };
      setState(next);
      return next;
    }

    // 법정 동의 기록 — 실패해도 흐름은 막지 않되(오프라인 등) 위치는 쓰지 않는다
    const saved = await settingsService.setConsent('location', true);
    if (!saved.ok) {
      const next: LocationState = { status: 'denied', reason: 'consent' };
      setState(next);
      return next;
    }

    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== Location.PermissionStatus.GRANTED) {
      const next: LocationState = { status: 'denied', reason: 'permission' };
      setState(next);
      return next;
    }

    return await readCoords(setState);
  }, []);

  return { state, request };
}
