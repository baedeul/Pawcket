// Infrastructure: 영상 편집 엔진 래퍼 (react-native-video-trim — FFmpeg-kit 번들)
//
// 트림·음소거·프레임 추출·길이 조회. 재인코딩(메타데이터 소거)은 여전히 video-transcode가
// 담당한다 — 편집은 그 앞단에서 한 번만 돈다.
//
// dynamic import 이유는 video-transcode.ts와 같다: 네이티브 의존 모듈을 최상위에서 import하면
// 미포함 빌드에서 앱이 실행 즉시 죽는다. 캐시하는 lazy 로더로 피한다.
type VideoTrimModule = typeof import('react-native-video-trim');

let modulePromise: Promise<VideoTrimModule> | null = null;

function loadVideoTrim(): Promise<VideoTrimModule> {
  if (!modulePromise) {
    modulePromise = import('react-native-video-trim');
  }
  return modulePromise;
}

/**
 * 입력은 항상 file:// URI로 넘긴다 — iOS 구현이 URL(string:)로 파싱해 스킴 없는 절대 경로는
 * "지원되지 않는 URL"로 거부한다(시뮬레이터 실측). 출력 경로(스킴 없음)도 같은 함수로 맞춘다.
 */
export function toFileUri(pathOrUri: string): string {
  return pathOrUri.startsWith('file://') ? pathOrUri : `file://${pathOrUri}`;
}

/** 원본 길이(ms). 선택기가 duration을 안 주는 자산(일부 Android)에서 쓴다. 실패 시 throw. */
export async function probeDurationMs(uri: string): Promise<number> {
  const { isValidFile } = await loadVideoTrim();
  const info = await isValidFile(toFileUri(uri));
  if (!info.isValid || info.duration <= 0) throw new Error('invalid video');
  return info.duration;
}

/** 구간 자르기(+음소거) — 결과 파일 URI. 정밀 트림(하드웨어 재인코딩)이라 키프레임 드리프트 없음. */
export async function trimVideo(
  uri: string,
  input: { startMs: number; endMs: number; removeAudio: boolean },
): Promise<string> {
  const { trim } = await loadVideoTrim();
  const result = await trim(toFileUri(uri), {
    startTime: Math.round(input.startMs),
    endTime: Math.round(input.endMs),
    removeAudio: input.removeAudio,
    enablePreciseTrimming: true,
    outputExt: 'mp4',
    type: 'video',
    saveToPhoto: false,
  });
  if (!result.success || !result.outputPath) throw new Error('trim failed');
  return toFileUri(result.outputPath);
}

/** 특정 시각의 프레임을 JPEG로 — 스트립(maxWidth 160)과 커버(720) 양쪽이 쓴다 */
export async function extractFrame(
  uri: string,
  input: { timeMs: number; maxWidth: number; quality?: number },
): Promise<string> {
  const { getFrameAt } = await loadVideoTrim();
  const result = await getFrameAt(toFileUri(uri), {
    time: input.timeMs,
    format: 'jpeg',
    quality: input.quality ?? 80,
    maxWidth: input.maxWidth,
    maxHeight: -1,
  });
  if (!result.outputPath) throw new Error('frame failed');
  return toFileUri(result.outputPath);
}

/** 임시 산출물 정리 — 실패는 무시(캐시 디렉터리라 OS가 결국 지운다) */
export async function discardTemp(uris: string[]): Promise<void> {
  if (uris.length === 0) return;
  try {
    const { deleteFile } = await loadVideoTrim();
    await Promise.all(uris.map((u) => deleteFile(toFileUri(u)).catch(() => false)));
  } catch {
    // 모듈 미포함 빌드 등 — 정리는 best effort
  }
}
