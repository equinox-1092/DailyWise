import * as SQLite from 'expo-sqlite';
import type { UnitOfWork } from '@/app/shared/application/ports';
import { MIGRATIONS } from './migrations';
import { withReadCache } from './read-cache';

export type Db = SQLite.SQLiteDatabase;

const migrate = async (db: Db): Promise<void> => {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let version = current; version < MIGRATIONS.length; version += 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
};

export const openDatabase = async (name = 'dailywise.db'): Promise<Db> => {
  const db = await SQLite.openDatabaseAsync(name);
  // WAL: lecturas y escrituras concurrentes sin bloquear la UI.
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;');
  await migrate(db);
  return withReadCache(db);
};

/**
 * Una transacción a la vez: todas comparten la conexión, y un segundo BEGIN fallaría y su ROLLBACK desharía la primera.
 * Por eso `run` no se puede llamar dentro de otro `run`: esperaría para siempre.
 */
export const sqliteUnitOfWork = (db: Db): UnitOfWork => {
  let last: Promise<unknown> = Promise.resolve();
  return {
    run<T>(work: () => Promise<T>): Promise<T> {
      const current = last.then(async () => {
        let result: T | undefined;
        await db.withTransactionAsync(async () => {
          result = await work();
        });
        return result as T;
      });
      last = current.catch(() => undefined);
      return current;
    },
  };
};
