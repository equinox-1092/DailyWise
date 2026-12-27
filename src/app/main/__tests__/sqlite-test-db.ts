import { DatabaseSync } from 'node:sqlite';
import type { Db } from '@/app/shared/data/sqlite/open-database';
import { MIGRATIONS } from '@/app/shared/data/sqlite/migrations';
import { withReadCache } from '@/app/shared/data/sqlite/read-cache';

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
  /** Lo que llegó de verdad a SQLite, sin lo que respondió la memoria de lecturas. */
  const queries: { sql: string; params: Param[] }[] = [];
  const prepare = (sql: string, params: Param[]) => {
    queries.push({ sql, params });
    return raw.prepare(sql);
  };
  const db = {
    queries,
    execAsync: async (sql: string) => raw.exec(sql),
    getFirstAsync: async (sql: string, ...params: Param[]) => prepare(sql, params).get(...norm(flat(params))) ?? null,
    getAllAsync: async (sql: string, ...params: Param[]) => prepare(sql, params).all(...norm(flat(params))),
    runAsync: async (sql: string, ...params: Param[]) => {
      const r = prepare(sql, params).run(...norm(flat(params)));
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
  // Con la misma memoria de lecturas que la app: si alguna quedara vieja, fallan los flujos.
  return withReadCache(db as unknown as Db);
};
