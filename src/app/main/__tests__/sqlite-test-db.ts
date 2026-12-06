import { DatabaseSync } from 'node:sqlite';
import type { Db } from '@/app/shared/data/sqlite/open-database';
import { MIGRATIONS } from '@/app/shared/data/sqlite/migrations';

type Param = string | number | null | undefined;
const norm = (params: Param[]) => params.map((p) => (p === undefined ? null : p));
const flat = (params: unknown[]): Param[] =>
  params.length === 1 && params[0] !== null && typeof params[0] === 'object' ? [] : (params as Param[]);

/**
 * Adaptador de pruebas: expone la misma API async que expo-sqlite sobre el SQLite de Node.
 * Así se prueban las migraciones y el SQL real de los repositorios sin un teléfono.
 */
export const createTestDb = (): Db => {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  MIGRATIONS.forEach((m) => raw.exec(m));
  const db = {
    execAsync: async (sql: string) => raw.exec(sql),
    getFirstAsync: async (sql: string, ...params: Param[]) => raw.prepare(sql).get(...norm(flat(params))) ?? null,
    getAllAsync: async (sql: string, ...params: Param[]) => raw.prepare(sql).all(...norm(flat(params))),
    runAsync: async (sql: string, ...params: Param[]) => {
      const r = raw.prepare(sql).run(...norm(flat(params)));
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    withTransactionAsync: async (fn: () => Promise<void>) => {
      raw.exec('BEGIN');
      try {
        await fn();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    explain: (sql: string, ...params: Param[]) =>
      raw.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...norm(params)).map((r: unknown) => String((r as { detail: string }).detail)),
  };
  return db as unknown as Db;
};
