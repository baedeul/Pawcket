// Infrastructure: 시청 콘텐츠 저장소 — 피드·숏폼 "본 것 강등"의 클라 축 (2026-08-25 결정)
//
// 왜 로컬인가: 서버 impression 테이블 없이도 "미시청 우선"을 만들 수 있고, 쓰기 트래픽이
// 0이다. 저장은 auth-storage의 expo-sqlite KV를 재사용한다 — AsyncStorage/MMKV를 새로
// 더하면 네이티브 의존성이 늘어 기존 dev-client 빌드가 깨진다(auth-storage.ts 서두 참조).
//
// 구조: Map<postId, lastSeenTs>. 재마킹 시 삭제 후 재삽입해 Map의 삽입 순서가 곧
// 최근 시청 순서가 된다(오래된 것이 앞). LRU 캡 500 — 넘치면 가장 오래 본 것부터 축출.
// 저장 실패는 조용히 삼킨다: 최악의 결과는 "본 게시물이 새것처럼 다시 앞에 온다"뿐이다.
import { authStorage } from './auth-storage';

const STORAGE_KEY = 'pawcket-seen-content';
const MAX_ENTRIES = 500;
const PERSIST_DEBOUNCE_MS = 2000;

const seen = new Map<string, number>();
let hydratedPromise: Promise<void> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void authStorage
      .setItem(STORAGE_KEY, JSON.stringify([...seen.entries()]))
      .catch(() => {}); // 저장 실패 = in-memory로 강등, 앱 동작에는 영향 없음
  }, PERSIST_DEBOUNCE_MS);
}

/** 최초 1회 sqlite → 메모리 복원. 여러 화면이 동시에 불러도 한 번만 읽는다. */
export function ensureHydrated(): Promise<void> {
  if (!hydratedPromise) {
    hydratedPromise = (async () => {
      try {
        const raw = await authStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const entries = JSON.parse(raw) as [string, number][];
        for (const [id, ts] of entries) {
          if (typeof id === 'string' && typeof ts === 'number' && !seen.has(id)) {
            seen.set(id, ts);
          }
        }
      } catch {
        // 손상된 저장분은 버린다 — 빈 상태로 시작
      }
    })();
  }
  return hydratedPromise;
}

/** 시청 기록. 처음 보는 id만 돌려준다 — post_viewed 계측의 중복 발화 게이트. */
export function markSeen(ids: string[]): string[] {
  const fresh: string[] = [];
  const now = Date.now();
  for (const id of ids) {
    if (!seen.has(id)) fresh.push(id);
    seen.delete(id); // 재삽입으로 "최근 본 것"이 Map 뒤쪽에 오게 한다
    seen.set(id, now);
  }
  while (seen.size > MAX_ENTRIES) {
    const oldest = seen.keys().next().value;
    if (oldest == null) break;
    seen.delete(oldest);
  }
  if (fresh.length > 0 || ids.length > 0) schedulePersist();
  return fresh;
}

export function isSeen(id: string): boolean {
  return seen.has(id);
}

export function lastSeenAt(id: string): number | null {
  return seen.get(id) ?? null;
}

/** 서버 강등용(p_seen_ids) — 최근 본 것부터 cap개. 배열 크기가 RPC 페이로드 상한이다. */
export function seenIdsForServer(cap = 300): string[] {
  return [...seen.keys()].slice(-cap).reverse();
}

/** 테스트 전용 — 모듈 싱글턴 초기화 */
export function __resetForTest(): void {
  seen.clear();
  hydratedPromise = null;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
}
