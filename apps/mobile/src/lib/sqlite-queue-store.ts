// Infrastructure: expo-sqlite 기반 QueueStore 구현 (Design §11.3 확정 사항)
import * as SQLite from 'expo-sqlite';
import type { QueueItem, QueueStore } from './offline-queue';

export async function createSqliteQueueStore(dbName = 'pawcket-queue.db'): Promise<QueueStore> {
  const db = await SQLite.openDatabaseAsync(dbName);
  await db.execAsync(`
    create table if not exists queue (
      id text primary key,
      kind text not null,
      payload text not null,
      attempts integer not null default 0,
      created_at integer not null
    );
  `);
  // v2 (#10): 소유 계정 열 — 기존 행은 null(레거시, 어느 계정이든 전송)
  const cols = await db.getAllAsync<{ name: string }>('pragma table_info(queue)');
  if (!cols.some((c) => c.name === 'user_id')) {
    await db.execAsync('alter table queue add column user_id text');
  }

  return {
    async enqueue(item: QueueItem) {
      await db.runAsync(
        'insert or ignore into queue (id, kind, payload, attempts, created_at, user_id) values (?, ?, ?, ?, ?, ?)',
        item.id,
        item.kind,
        JSON.stringify(item.payload),
        item.attempts,
        item.createdAt,
        item.userId ?? null,
      );
    },
    async peekBatch(limit: number, ownerId?: string | null) {
      type Row = { id: string; kind: string; payload: string; attempts: number; created_at: number; user_id: string | null };
      const rows = ownerId == null
        ? await db.getAllAsync<Row>('select * from queue order by created_at asc limit ?', limit)
        : await db.getAllAsync<Row>(
            'select * from queue where user_id is null or user_id = ? order by created_at asc limit ?',
            ownerId,
            limit,
          );
      return rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        payload: JSON.parse(r.payload) as Record<string, unknown>,
        attempts: r.attempts,
        createdAt: r.created_at,
        userId: r.user_id,
      }));
    },
    async remove(id: string) {
      await db.runAsync('delete from queue where id = ?', id);
    },
    async bumpAttempts(id: string) {
      await db.runAsync('update queue set attempts = attempts + 1 where id = ?', id);
    },
    async size() {
      const row = await db.getFirstAsync<{ n: number }>('select count(*) as n from queue');
      return row?.n ?? 0;
    },
  };
}
