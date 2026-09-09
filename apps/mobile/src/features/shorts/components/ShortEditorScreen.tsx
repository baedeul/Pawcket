// Presentation: 숏폼 편집 화면 — 트림 · 커버 프레임 · 소리 끄기 (2026-09-02 결정)
//
// 갤러리에서 고른 원본을 받아 ShortDraft를 내보낸다. 이 화면은 파일을 만들지 않는다 —
// FFmpeg는 업로드 시점(shortsService.upload)에 한 번만 돈다. 미리보기는 expo-video,
// 프레임 스트립은 react-native-video-trim getFrameAt(저해상 JPEG 12장).
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

import {
  clampCover,
  clampRange,
  formatClock,
  initialRange,
  rangeLengthMs,
  stripSampleTimes,
  TRIM_MAX_MS,
  type ShortDraft,
  type TrimRange,
} from '@/domain/video-trim';
import { discardTemp, extractFrame } from '@/lib/video-edit';
import { Screen } from '@/components/Screen';
import { SwipeBack } from '@/components/SwipeBack';
import { Chip, PillButton, ScreenHeader } from '@/components/ui';
import { IcPlay } from '@/components/icons';
import { colors, fonts, radius } from '@/theme';

export interface ShortSource {
  uri: string;
  durationMs: number;
}

interface Props {
  /** null이면 닫힘 */
  source: ShortSource | null;
  onClose: () => void;
  onNext: (draft: ShortDraft) => void;
}

const STRIP_COUNT = 12;
const HANDLE_W = 22;

export function ShortEditorScreen({ source, onClose, onNext }: Props) {
  return (
    <Modal visible={source != null} animationType="slide" onRequestClose={onClose}>
      {source && <Editor key={source.uri} source={source} onClose={onClose} onNext={onNext} />}
    </Modal>
  );
}

/** Modal 안쪽을 별도 컴포넌트로 — source가 바뀔 때 key로 상태를 통째로 리셋한다 */
function Editor({ source, onClose, onNext }: { source: ShortSource; onClose: () => void; onNext: (d: ShortDraft) => void }) {
  const { uri, durationMs } = source;
  const [range, setRange] = useState<TrimRange>(() => initialRange(durationMs));
  const [coverMs, setCoverMs] = useState(0);
  const [mute, setMute] = useState(false);
  const [frames, setFrames] = useState<string[]>([]);
  const [currentMs, setCurrentMs] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [stripW, setStripW] = useState(0);
  const rangeRef = useRef(range);
  rangeRef.current = range;

  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.25;
    p.play();
  });

  // 선택 구간 안에서 루프 — 끝에 닿으면 시작으로. 플레이헤드 갱신은 250ms 단위로만
  // (매 이벤트마다 setState하면 썸네일 24장이 함께 리렌더돼 저사양·에뮬레이터에서 터치가 밀린다)
  const lastShownMs = useRef(-1);
  useEffect(() => {
    const onTime = player.addListener('timeUpdate', ({ currentTime }) => {
      const ms = currentTime * 1000;
      const r = rangeRef.current;
      if (ms >= r.endMs || ms < r.startMs - 500) {
        player.currentTime = r.startMs / 1000;
      }
      if (Math.abs(ms - lastShownMs.current) >= 200) {
        lastShownMs.current = ms;
        setCurrentMs(ms);
      }
    });
    const onEnd = player.addListener('playToEnd', () => {
      player.currentTime = rangeRef.current.startMs / 1000;
      player.play();
    });
    return () => {
      onTime.remove();
      onEnd.remove();
    };
  }, [player]);

  useEffect(() => {
    player.muted = mute;
  }, [mute, player]);

  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [playing, player]);

  // 프레임 스트립 — 순차 추출(동시 FFmpeg 12개는 저사양에서 버벅인다), 언마운트 시 정리
  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    void (async () => {
      for (const t of stripSampleTimes(durationMs, STRIP_COUNT)) {
        if (!alive) break;
        try {
          const f = await extractFrame(uri, { timeMs: t, maxWidth: 160, quality: 60 });
          made.push(f);
          if (alive) setFrames((prev) => [...prev, f]);
        } catch (cause) {
          // 프레임 하나 실패는 칸 하나 비움 — 편집 자체는 계속
          if (__DEV__) console.warn('[short-editor] frame extract failed', t, cause);
        }
      }
    })();
    return () => {
      alive = false;
      void discardTemp(made);
    };
  }, [uri, durationMs]);

  const msToX = (ms: number) => (stripW > 0 ? (ms / durationMs) * stripW : 0);
  const xToMs = (x: number) => (stripW > 0 ? (x / stripW) * durationMs : 0);

  // 핸들 드래그 — 잡는 순간의 위치를 기준으로 dx만 더한다(핸들이 손가락을 따라오게)
  const makeHandle = (handle: 'start' | 'end') => {
    const originMs = { current: 0 };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Android: 부모 ScrollView가 이동 중 응답자를 빼앗아 드래그가 끊긴다(에뮬레이터 실측) —
      // 종료 요청을 거부하고 네이티브 응답자를 막는다
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        originMs.current = handle === 'start' ? rangeRef.current.startMs : rangeRef.current.endMs;
        setPlaying(false);
      },
      onPanResponderMove: (_e, g) => {
        const ms = originMs.current + xToMs(g.dx);
        const next =
          handle === 'start'
            ? clampRange({ startMs: ms, endMs: rangeRef.current.endMs }, durationMs, 'start')
            : clampRange({ startMs: rangeRef.current.startMs, endMs: ms }, durationMs, 'end');
        setRange(next);
        setCoverMs((c) => clampCover(c, next));
        player.currentTime = (handle === 'start' ? next.startMs : Math.max(next.startMs, next.endMs - 1000)) / 1000;
      },
      onPanResponderRelease: () => {
        player.currentTime = rangeRef.current.startMs / 1000;
        setPlaying(true);
      },
    });
  };
  const startPan = useMemo(() => makeHandle('start'), [stripW, durationMs]);
  const endPan = useMemo(() => makeHandle('end'), [stripW, durationMs]);

  // 커버 — 스트립을 탭/드래그해 고른다(선택 구간 밖은 안으로)
  const coverPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (e) => setCoverMs(clampCover(xToMs(e.nativeEvent.locationX), rangeRef.current)),
        onPanResponderMove: (e) => setCoverMs(clampCover(xToMs(e.nativeEvent.locationX), rangeRef.current)),
      }),
    [stripW, durationMs],
  );

  const lengthMs = rangeLengthMs(range);
  const atMax = lengthMs >= TRIM_MAX_MS - 1;
  const coverFrame = frames.length > 0 ? frames[Math.min(frames.length - 1, Math.floor((coverMs / durationMs) * frames.length))] : null;

  const submit = () => onNext({ sourceUri: uri, durationMs, range, mute, coverMs: clampCover(coverMs, range) });

  return (
    <SwipeBack onBack={onClose}>
      <Screen withBottom testID="short-editor">
        <ScreenHeader
          title="영상 편집"
          onBack={onClose}
          backTestID="short-editor-back"
          right={<PillButton title="다음" small onPress={submit} testID="short-editor-next" />}
        />

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* 미리보기 — 탭으로 재생/정지 */}
        <Pressable
          style={styles.preview}
          onPress={() => setPlaying((p) => !p)}
          accessibilityRole="button"
          accessibilityLabel={playing ? '일시정지' : '재생'}
          testID="short-editor-preview"
        >
          <VideoView player={player} style={styles.video} contentFit="contain" nativeControls={false} />
          {!playing && (
            <View style={styles.playBadge} pointerEvents="none">
              <IcPlay width={28} height={28} color="#ffffff" />
            </View>
          )}
        </Pressable>

        {/* 구간 */}
        <View style={styles.labelRow}>
          <Text style={styles.sectionTitle}>구간</Text>
          <Text style={[styles.rangeLabel, atMax && styles.rangeLabelMax]} testID="short-editor-range-label">
            {formatClock(range.startMs)} – {formatClock(range.endMs)} · {Math.floor(lengthMs / 1000)}초{atMax ? ' (최대 60초)' : ''}
          </Text>
        </View>
        <View style={styles.strip} onLayout={(e: LayoutChangeEvent) => setStripW(e.nativeEvent.layout.width)}>
          <FrameStrip frames={frames} />
          {stripW > 0 && (
            <>
              {/* 구간 밖 어둡게 */}
              <View style={[styles.dim, { left: 0, width: msToX(range.startMs) }]} pointerEvents="none" />
              <View style={[styles.dim, { left: msToX(range.endMs), right: 0 }]} pointerEvents="none" />
              {/* 선택 테두리 */}
              <View
                style={[styles.selection, { left: msToX(range.startMs), width: Math.max(0, msToX(range.endMs) - msToX(range.startMs)) }]}
                pointerEvents="none"
              />
              {/* 플레이헤드 */}
              <View style={[styles.playhead, { left: msToX(Math.min(Math.max(currentMs, range.startMs), range.endMs)) }]} pointerEvents="none" />
              {/* 핸들 — 44×44 터치 */}
              <View
                {...startPan.panHandlers}
                style={[styles.handle, { left: msToX(range.startMs) - HANDLE_W / 2 }]}
                testID="short-editor-trim-start"
                accessibilityRole="adjustable"
                accessibilityLabel="시작 지점"
              >
                <View style={styles.handleBar} />
              </View>
              <View
                {...endPan.panHandlers}
                style={[styles.handle, { left: msToX(range.endMs) - HANDLE_W / 2 }]}
                testID="short-editor-trim-end"
                accessibilityRole="adjustable"
                accessibilityLabel="끝 지점"
              >
                <View style={styles.handleBar} />
              </View>
            </>
          )}
        </View>

        {/* 커버 */}
        <View style={styles.labelRow}>
          <Text style={styles.sectionTitle}>커버</Text>
          <Text style={styles.rangeLabel}>{formatClock(coverMs)}</Text>
        </View>
        <View style={styles.coverRow}>
          <View style={styles.coverPreview}>
            {coverFrame ? <Image source={{ uri: coverFrame }} style={styles.coverImage} /> : <ActivityIndicator color={colors.primary} />}
          </View>
          <View style={[styles.strip, styles.coverStrip]} {...coverPan.panHandlers} testID="short-editor-cover-strip">
            <FrameStrip frames={frames} />
            {stripW > 0 && (
              <>
                <View style={[styles.dim, { left: 0, width: msToX(range.startMs) }]} pointerEvents="none" />
                <View style={[styles.dim, { left: msToX(range.endMs), right: 0 }]} pointerEvents="none" />
                <View style={[styles.coverMarker, { left: msToX(coverMs) - 2 }]} pointerEvents="none" />
              </>
            )}
          </View>
        </View>

        {/* 소리 */}
        <View style={styles.chips}>
          <Chip
            label={mute ? '소리 끔' : '소리 끄기'}
            tone="green"
            selected={mute}
            onPress={() => setMute((m) => !m)}
            testID="short-editor-mute"
            accessibilityLabel="소리 끄기"
          />
        </View>
        <Text style={styles.hint}>최대 60초까지 올릴 수 있어요. 위치 정보는 올릴 때 지워져요.</Text>
        </ScrollView>
      </Screen>
    </SwipeBack>
  );
}

const FrameStrip = memo(function FrameStrip({ frames }: { frames: string[] }) {
  return (
    <View style={styles.frames} pointerEvents="none">
      {Array.from({ length: STRIP_COUNT }, (_, i) =>
        frames[i] ? (
          <Image key={i} source={{ uri: frames[i] }} style={styles.frame} />
        ) : (
          <View key={i} style={[styles.frame, styles.frameSkeleton]} />
        ),
      )}
    </View>
  );
});

const STRIP_H = 56;

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 24 },
  preview: {
    aspectRatio: 9 / 12,
    maxHeight: 360,
    alignSelf: 'center',
    width: '100%',
    borderRadius: radius.cardLg,
    overflow: 'hidden',
    backgroundColor: colors.dark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  video: { width: '100%', height: '100%' },
  playBadge: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 16, marginBottom: 8 },
  sectionTitle: { fontSize: 14, fontFamily: fonts.bold, color: colors.textPrimary },
  rangeLabel: { fontSize: 13, fontFamily: fonts.medium, color: colors.textSecondary },
  rangeLabelMax: { color: colors.coralText },
  strip: { height: STRIP_H, borderRadius: 10, overflow: 'visible', backgroundColor: colors.checkIdle },
  frames: { flexDirection: 'row', height: STRIP_H, borderRadius: 10, overflow: 'hidden' },
  frame: { flex: 1, height: STRIP_H, backgroundColor: colors.checkIdle },
  frameSkeleton: { backgroundColor: colors.progressTrack },
  dim: { position: 'absolute', top: 0, height: STRIP_H, backgroundColor: 'rgba(255,244,236,0.72)' },
  selection: { position: 'absolute', top: 0, height: STRIP_H, borderWidth: 3, borderColor: colors.primary, borderRadius: 8 },
  playhead: { position: 'absolute', top: -4, width: 2, height: STRIP_H + 8, backgroundColor: colors.textPrimary },
  handle: {
    position: 'absolute',
    top: (STRIP_H - 44) / 2,
    width: HANDLE_W,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleBar: { width: 10, height: STRIP_H + 6, borderRadius: 5, backgroundColor: colors.primary, borderWidth: 2, borderColor: '#ffffff' },
  coverRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  coverPreview: {
    width: 44,
    height: STRIP_H,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.checkIdle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverImage: { width: '100%', height: '100%' },
  coverStrip: { flex: 1 },
  coverMarker: { position: 'absolute', top: -3, width: 4, height: STRIP_H + 6, borderRadius: 2, backgroundColor: colors.coral, borderWidth: 1, borderColor: '#ffffff' },
  chips: { flexDirection: 'row', marginTop: 16 },
  hint: { marginTop: 12, fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
});
