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

  return {
    async enqueue(item: QueueItem) {
      await db.runAsync(
        'insert or ignore into queue (id, kind, payload, attempts, created_at) values (?, ?, ?, ?, ?)',
        item.id,
        item.kind,
        JSON.stringify(item.payload),
        item.attempts,
        item.createdAt,
      );
    },
    async peekBatch(limit: number) {
      const rows = await db.getAllAsync<{
        id: string;
        kind: string;
        payload: string;
        attempts: number;
        created_at: number;
      }>('select * from queue order by created_at asc limit ?', limit);
      return rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        payload: JSON.parse(r.payload) as Record<string, unknown>,
        attempts: r.attempts,
        createdAt: r.created_at,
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
