// deno test supabase/functions/account-delete/media_test.ts
import { chunk, listAllEntries, selectDeletable } from './media.ts';

function eq<T>(a: T, b: T, msg: string) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);
}

Deno.test('페이지가 꽉 차면 다음 페이지를 읽는다 (1,001개 이상 정리)', async () => {
  const calls: number[] = [];
  const names = await listAllEntries(async (offset, limit) => {
    calls.push(offset);
    const total = 2_305;
    const page = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({ name: `f${offset + i}.jpg` }));
    return { data: page, error: null };
  }, 1000);
  eq(names.length, 2_305, 'all names');
  eq(calls, [0, 1000, 2000], 'three pages');
});

Deno.test('정확히 페이지 크기면 빈 페이지를 한 번 더 읽고 끝난다', async () => {
  const calls: number[] = [];
  const names = await listAllEntries(async (offset, limit) => {
    calls.push(offset);
    return { data: offset === 0 ? Array.from({ length: limit }, (_, i) => ({ name: `f${i}` })) : [], error: null };
  }, 10);
  eq(names.length, 10, 'names');
  eq(calls, [0, 10], 'two calls');
});

Deno.test('list 오류는 던진다 — 호출부가 auth 삭제 전에 멈춘다', async () => {
  let threw = false;
  try {
    await listAllEntries(async () => ({ data: null, error: { message: 'boom' } }));
  } catch (e) {
    threw = (e as Error).message.includes('boom');
  }
  eq(threw, true, 'throws');
});

Deno.test('보존 경로는 삭제 목록에서 빠진다', () => {
  const keep = new Set(['u1/keep.jpg', 'u1/avatar.jpg']);
  eq(selectDeletable('u1', ['a.mp4', 'keep.jpg', 'avatar.jpg', 'b.jpg'], keep), ['u1/a.mp4', 'u1/b.jpg'], 'filtered');
});

Deno.test('chunk', () => {
  eq(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]], 'chunks');
});
