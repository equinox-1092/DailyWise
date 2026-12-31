import { File } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { randomBytes } from 'react-native-quick-crypto';
import { type DbFiles, type KeyStore, openSafely } from './encrypted-file';
import { type Db, migrate } from './open-database';
import { withReadCache } from './read-cache';

const KEY = 'dailywise.db.clave';
const READY = 'dailywise.db.cifrada';

/** La clave es aleatoria y vive en el almacenamiento cifrado del teléfono (Android Keystore). No sale de ahí. */
const keyStore: KeyStore = {
  async loadKey() {
    const key = await SecureStore.getItemAsync(KEY);
    return key !== null && /^[0-9a-f]{64}$/.test(key) ? key : null;
  },
  async createKey() {
    const key = Array.from(new Uint8Array(randomBytes(32)), (b) => b.toString(16).padStart(2, '0')).join('');
    await SecureStore.setItemAsync(KEY, key);
    // Se lee otra vez: cifrar con una clave que no se guardó dejaría la base cerrada para siempre.
    if ((await SecureStore.getItemAsync(KEY)) !== key) throw new Error('la clave no se guardó');
    return key;
  },
  isReady: async () => (await SecureStore.getItemAsync(READY)) === '1',
  setReady: (ready) => (ready ? SecureStore.setItemAsync(READY, '1') : SecureStore.deleteItemAsync(READY)),
};

const folder = String(SQLite.defaultDatabaseDirectory);
/** Clave directa (no una contraseña): no hace falta derivarla, y la app abre igual de rápido. */
const raw = (key: string) => `"x'${key}'"`;

const files: DbFiles<Db> = {
  async supported() {
    const probe = await SQLite.openDatabaseAsync(':memory:');
    const row = await probe.getFirstAsync('PRAGMA cipher_version');
    await probe.closeAsync();
    return row !== null;
  },
  exists: (name) => new File(`file://${folder}/${name}`).exists,
  openPlain: (name) => SQLite.openDatabaseAsync(name),
  async openEncrypted(name, key) {
    const db = await SQLite.openDatabaseAsync(name);
    try {
      await db.execAsync(`PRAGMA key = ${raw(key)}`);
      await db.getFirstAsync('SELECT COUNT(*) AS n FROM sqlite_master'); // con otra clave, falla aquí
      return db;
    } catch (error) {
      await db.closeAsync().catch(() => undefined);
      throw error;
    }
  },
  close: (db) => db.closeAsync(),
  async exportTo(db, name, key) {
    const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    await db.execAsync(`ATTACH DATABASE '${`${folder}/${name}`.replaceAll("'", "''")}' AS cifrada KEY ${raw(key)}`);
    try {
      await db.getFirstAsync("SELECT sqlcipher_export('cifrada')");
      await db.execAsync(`PRAGMA cifrada.user_version = ${row?.user_version ?? 0}`);
    } finally {
      await db.execAsync('DETACH DATABASE cifrada');
    }
  },
  async fingerprint(db) {
    const tables = await db.getAllAsync<{ name: string; sql: string }>("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
    const parts = [JSON.stringify(await db.getFirstAsync('PRAGMA user_version'))];
    for (const { name, sql } of tables) {
      const money = sql.includes('amount_cents') ? 'COALESCE(SUM(amount_cents), 0)' : '0';
      parts.push(`${name}:${JSON.stringify(await db.getFirstAsync(`SELECT COUNT(*) AS n, ${money} AS c FROM "${name}"`))}`);
    }
    return parts.join('|');
  },
  remove: (name) => SQLite.deleteDatabaseAsync(name),
};

export const openDatabase = async (): Promise<Db> => {
  const db = await openSafely(files, keyStore);
  // WAL: lecturas y escrituras concurrentes sin bloquear la UI.
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;');
  await migrate(db);
  return withReadCache(db);
};
