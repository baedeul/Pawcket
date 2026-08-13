// Infrastructure: 영상 재인코딩 래퍼 (react-native-compressor)
//
// 재인코딩이 GPS·기기 메타데이터를 소거한다 — 서버(video-ingest)는 잔존 여부를 검증만 한다
// (Design v2.0 §2.2, PRD v2.0 §12.2). 720p·H.264로 통일해 전송 원가를 캡한다 (§21).
//
// dynamic import 이유: 이 모듈은 네이티브 의존이라 최상위 import 시 모듈 평가 시점에
// 네이티브 접근이 일어날 수 있다 — 미포함 빌드에서 앱이 실행 즉시 죽는 결함 클래스
// (analysis v0.9 F-5: errorCodes.js 사례와 동일). 캐시하는 lazy 로더로 피한다.
type CompressorModule = typeof import('react-native-compressor');

let compressorPromise: Promise<CompressorModule> | null = null;

function loadCompressor(): Promise<CompressorModule> {
  if (!compressorPromise) {
    compressorPromise = import('react-native-compressor');
  }
  return compressorPromise;
}

/** 720p H.264 재인코딩 — 결과 파일 uri 반환. 실패 시 throw(호출자 서비스가 Result로 감싼다). */
export async function transcodeForShorts(uri: string): Promise<string> {
  const { Video } = await loadCompressor();
  return Video.compress(uri, {
    compressionMethod: 'manual',
    maxSize: 1280, // 긴 변 기준 — 세로 영상이면 720x1280
    bitrate: 2_500_000, // 약 2.5Mbps (PRD §21.2 무료 티어 캡)
  });
}
