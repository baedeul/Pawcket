// account-delete 미디어 정리 — 순수 헬퍼 (외부 점검 #7·#8, 2026-09-20)
//
// #7: list(limit:1000) 한 번만 읽고 오류를 무시했다 → 페이지를 끝까지 돌고, 오류는 던져서
//     호출부가 auth 삭제 전에 멈추게 한다.
// #8: keep_posts=true여도 사용자 폴더를 통째로 지웠다 → 보존 게시물의 미디어·커버, 남아 있는
//     공동 펫 아바타는 제외 목록으로 받는다.

export interface StorageEntry {
  name: string;
}

export type ListPage = (
  offset: number,
  limit: number,
) => Promise<{ data: StorageEntry[] | null; error: { message: string } | null }>;

/** 사용자 폴더의 파일 이름 전량 — 페이지가 꽉 찼으면 다음 페이지를 읽는다. 오류는 던진다. */
export async function listAllEntries(list: ListPage, pageSize = 1000): Promise<string[]> {
  const names: string[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await list(offset, pageSize);
    if (error) throw new Error(`storage list failed at offset ${offset}: ${error.message}`);
    const page = data ?? [];
    for (const entry of page) names.push(entry.name);
    if (page.length < pageSize) break;
  }
  return names;
}

/** 삭제할 전체 경로 — 보존 경로(keep)는 제외 */
export function selectDeletable(userId: string, names: string[], keep: ReadonlySet<string>): string[] {
  return names.map((n) => `${userId}/${n}`).filter((path) => !keep.has(path));
}

/** 큰 배열을 n개씩 */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
