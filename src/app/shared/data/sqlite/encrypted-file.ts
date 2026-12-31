/**
 * Pasa la base de datos a un archivo cifrado sin arriesgar los datos. El archivo sin cifrar se borra solo cuando el cifrado
 * ya se abrió bien en otro arranque; si algo falla antes, la app sigue con el de siempre y lo intenta la próxima vez.
 */
export interface DbFiles<T> {
  /** false: esta versión de la app se compiló sin cifrado. */
  supported(): Promise<boolean>;
  exists(name: string): boolean;
  openPlain(name: string): Promise<T>;
  /** Lanza si la clave no abre el archivo. */
  openEncrypted(name: string, key: string): Promise<T>;
  close(db: T): Promise<void>;
  /** Copia todo `db` a un archivo cifrado nuevo. */
  exportTo(db: T, name: string, key: string): Promise<void>;
  /** Huella del contenido: filas por tabla y versión del esquema. Debe ser igual en el original y en la copia. */
  fingerprint(db: T): Promise<string>;
  remove(name: string): Promise<void>;
}

export interface KeyStore {
  loadKey(): Promise<string | null>;
  createKey(): Promise<string>;
  /** La copia cifrada se comprobó: desde aquí manda ella. */
  isReady(): Promise<boolean>;
  setReady(ready: boolean): Promise<void>;
}

export const PLAIN = 'dailywise.db';
export const ENCRYPTED = 'dailywise-cifrada.db';

export const openSafely = async <T>(files: DbFiles<T>, keys: KeyStore): Promise<T> => {
  if (!(await files.supported())) return files.openPlain(PLAIN);

  if (await keys.isReady()) {
    const key = await keys.loadKey();
    if (key !== null) {
      // Si falla, se avisa y no se toca nada: volver al original perdería lo anotado desde que se copió.
      const db = await files.openEncrypted(ENCRYPTED, key);
      // Segundo arranque con la copia: el original ya no hace falta.
      if (files.exists(PLAIN)) await files.remove(PLAIN).catch(() => undefined);
      return db;
    }
    // Sin la clave nadie puede leer la copia. Si queda el original, se recupera; si no, se avisa.
    if (!files.exists(PLAIN)) throw new Error('base cifrada sin clave');
    await keys.setReady(false);
  }

  const fresh = !files.exists(PLAIN);
  // Hay un archivo cifrado, no hay original y se perdió la señal: son los datos del usuario, no una copia a medias.
  if (fresh && files.exists(ENCRYPTED)) {
    const key = await keys.loadKey();
    if (key === null) throw new Error('base cifrada sin clave');
    const db = await files.openEncrypted(ENCRYPTED, key);
    await keys.setReady(true);
    return db;
  }

  const plain = await files.openPlain(PLAIN);
  let copy: T | null = null;
  try {
    const key = (await keys.loadKey()) ?? (await keys.createKey());
    if (files.exists(ENCRYPTED)) await files.remove(ENCRYPTED); // una copia a medias
    await files.exportTo(plain, ENCRYPTED, key);
    copy = await files.openEncrypted(ENCRYPTED, key);
    if ((await files.fingerprint(copy)) !== (await files.fingerprint(plain))) throw new Error('la copia cifrada no coincide');
    await keys.setReady(true);
  } catch {
    if (copy !== null) await files.close(copy).catch(() => undefined);
    await files.remove(ENCRYPTED).catch(() => undefined);
    return plain;
  }
  await files.close(plain).catch(() => undefined);
  return copy;
};
