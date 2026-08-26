// Domain: 숏폼 무한 루프 배열 구성 (순수 함수, vitest 대상)
//
// 신선분(fresh, 서버 최신순)이 끝나면 같은 코퍼스를 다시 돈다. 각 바퀴는
// **미시청 우선 → 본 지 오래된 순**으로 재정렬한다 — "본 걸 또 보여주더라도
// 안 본 것·오래 안 본 것이 먼저"(2026-08-25 결정). tiebreak은 원래 인덱스라 결정적.
// 고유 숏폼이 minUniqueForRecycle 미만이면 리사이클하지 않는다 — 한두 개를 무한
// 반복하는 것은 멈추는 것보다 나쁜 UX고, 로컬 E2E(시드 1개)의 기존 동작을 보존한다.
export function buildShortsLoop<T extends { id: string }>(input: {
  fresh: T[];
  cycles: number;
  lastSeenAt: (id: string) => number | null;
  minUniqueForRecycle: number;
}): (T & { listKey: string })[] {
  const { fresh, cycles, lastSeenAt, minUniqueForRecycle } = input;
  const base = fresh.map((s) => ({ ...s, listKey: s.id }));
  if (cycles <= 0 || fresh.length < minUniqueForRecycle) return base;

  const reordered = fresh
    .map((s, index) => ({ s, index, seenAt: lastSeenAt(s.id) }))
    .sort((a, b) => {
      const aSeen = a.seenAt != null;
      const bSeen = b.seenAt != null;
      if (aSeen !== bSeen) return aSeen ? 1 : -1; // 미시청 먼저
      if (aSeen && bSeen && a.seenAt !== b.seenAt) return a.seenAt! - b.seenAt!; // 오래 안 본 순
      return a.index - b.index;
    })
    .map((x) => x.s);

  const out = base;
  for (let c = 1; c <= cycles; c++) {
    for (const s of reordered) out.push({ ...s, listKey: `${s.id}:r${c}` });
  }
  return out;
}
