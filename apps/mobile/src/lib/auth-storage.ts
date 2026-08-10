// Infrastructure: Supabase Auth 세션 저장소 (expo-sqlite 기반)
//
// React Native에는 localStorage가 없다. supabase-js에 storage를 주지 않으면
// persistSession:true여도 세션이 메모리에만 남아 앱을 껐다 켤 때마다 다시 로그인해야 한다.
// E2E 흐름이 앱을 재시작할 때마다 로그인 화면으로 돌아가는 것을 보고 발견했다.
//
// AsyncStorage 대신 expo-sqlite를 쓰는 이유: 오프라인 큐(sqlite-queue-store.ts)가 이미
// 이 네이티브 모듈을 쓰고 있어 빌드에 포함돼 있다. 새 네이티브 의존성을 더하면
// 기존 dev-client 빌드가 즉시 깨지고 재빌드 전까지 앱이 뜨지 않는다.
//
// 보안 주의: SQLite는 암호화되지 않는다. 탈옥·루팅 기기에서는 세션 토큰이 노출될 수 있다.
// 민감도가 더 올라가면 expo-secure-store로 옮길 것 (네이티브 의존성 추가 → 재빌드 필요).
import * as SQLite from 'expo-sqlite';

const DB_NAME = 'pawcket-auth.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(
        'create table if not exists auth_kv (key text primary key, value text not null);',
      );
      return db;
    })();
  }
  return dbPromise;
}

/** supabase-js가 요구하는 SupportedStorage 형태 (getItem/setItem/removeItem) */
export const authStorage = {
  async getItem(key: string): Promise<string | null> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      'select value from auth_kv where key = ?',
      key,
    );
    return row?.value ?? null;
  },

  async setItem(key: string, value: string): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      'insert into auth_kv (key, value) values (?, ?) on conflict(key) do update set value = excluded.value',
      key,
      value,
    );
  },

  async removeItem(key: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('delete from auth_kv where key = ?', key);
  },
};
