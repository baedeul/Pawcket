// Domain: 홈 피드 페이지 전이 — 팔로잉 → For You → 리사이클 (순수 함수, vitest 대상)
//
// 무한 피드 계약 (2026-08-25 결정): 신선한 콘텐츠가 바닥나면 코퍼스를 처음부터 다시
// 돌린다(리사이클). 단 고유 게시물이 한 페이지(PAGE_SIZE)도 안 되면 리사이클하지
// 않는다 — 서너 개를 무한 반복하는 것은 멈추는 것보다 나쁜 UX고, 로컬 E2E 시드처럼
// 작은 데이터셋에서 기존 동작(조용한 종료)을 유지해 흐름들을 안정시킨다.
export type FeedPageParam =
  | { phase: 'following'; before?: string }
  | { phase: 'foryou'; offset: number }
  | { phase: 'recycle'; offset: number; cycle: number };

export function nextFeedPageParam(input: {
  lastParam: FeedPageParam;
  lastPageCount: number;
  /** 마지막 페이지 마지막 행의 created_at — following keyset 전진용 */
  lastPageLastCreatedAt: string | null;
  /** fresh(팔로잉+For You) 페이지 합집합의 고유 게시물 수 — 리사이클 진입 임계 판정 */
  uniqueFetchedCount: number;
  pageSize: number;
}): FeedPageParam | undefined {
  const { lastParam, lastPageCount, lastPageLastCreatedAt, uniqueFetchedCount, pageSize } = input;

  if (lastParam.phase === 'following') {
    if (lastPageCount === pageSize && lastPageLastCreatedAt) {
      return { phase: 'following', before: lastPageLastCreatedAt };
    }
    return { phase: 'foryou', offset: 0 };
  }

  if (lastParam.phase === 'foryou') {
    if (lastPageCount === pageSize) {
      return { phase: 'foryou', offset: lastParam.offset + lastPageCount };
    }
    // For You 소진 — 코퍼스가 한 페이지 이상일 때만 리사이클 진입
    if (uniqueFetchedCount >= pageSize) {
      return { phase: 'recycle', offset: 0, cycle: 1 };
    }
    return undefined;
  }

  // recycle
  if (lastPageCount === pageSize) {
    return { phase: 'recycle', offset: lastParam.offset + lastPageCount, cycle: lastParam.cycle };
  }
  if (lastPageCount > 0) {
    // 한 바퀴 끝 — 다음 바퀴
    return { phase: 'recycle', offset: 0, cycle: lastParam.cycle + 1 };
  }
  // 0건 = 코퍼스가 비워짐(삭제 등) — refetch 루프 방지
  return undefined;
}
