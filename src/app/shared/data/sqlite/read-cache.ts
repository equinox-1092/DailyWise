import type { Db } from './open-database';

/** Un resultado más largo (un respaldo, todas las compras con tarjeta) no se queda en memoria. */
const MAX_ROWS = 200;
const MAX_ENTRIES = 300;
/** La contraseña cifrada no se guarda en memoria. */
const PRIVATE = /\bFROM users\b/;

/**
 * La misma lectura no se repite: al abrir la app, la racha, Inicio, el widget y los avisos piden casi lo mismo a la vez.
 * Todas comparten una respuesta hasta que una escritura cambie alguna fila. Vale porque toda la app usa esta conexión y
 * ninguna consulta depende de la hora. Las filas se comparten: quien las recibe no las modifica.
 */
export const withReadCache = (db: Db): Db => {
  const answers = new Map<string, Promise<unknown>>();

  const read = (method: 'getAllAsync' | 'getFirstAsync', sql: string, params: (string | number | null)[]): Promise<unknown> => {
    const load = (): Promise<unknown> => (method === 'getAllAsync' ? db.getAllAsync(sql, ...params) : db.getFirstAsync(sql, ...params));
    if (PRIVATE.test(sql)) return load();
    const key = JSON.stringify([method, sql, params]);
    const known = answers.get(key);
    if (known) return known;
    if (answers.size >= MAX_ENTRIES) answers.clear();
    const answer = load();
    answers.set(key, answer);
    const forget = () => answers.get(key) === answer && answers.delete(key);
    answer.then((rows) => Array.isArray(rows) && rows.length > MAX_ROWS && forget(), forget);
    return answer;
  };

  const own: Record<string, unknown> = {
    getAllAsync: (sql: string, ...params: (string | number | null)[]) => read('getAllAsync', sql, params),
    getFirstAsync: (sql: string, ...params: (string | number | null)[]) => read('getFirstAsync', sql, params),
    async runAsync(sql: string, ...params: (string | number | null)[]) {
      const result = await db.runAsync(sql, ...params);
      if (result.changes > 0) answers.clear();
      return result;
    },
    async execAsync(sql: string) {
      await db.execAsync(sql);
      answers.clear();
    },
    // También si falla: lo leído durante la transacción ya no existe.
    withTransactionAsync: (work: () => Promise<void>) => db.withTransactionAsync(work).finally(() => answers.clear()),
  };
  return new Proxy(db, {
    get(target, name) {
      if (typeof name === 'string' && name in own) return own[name];
      const value: unknown = Reflect.get(target, name);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
};
