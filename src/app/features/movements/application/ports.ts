export interface PickedPhoto {
  name: string;
  /** La foto más nítida que hay: la copia para leer o, si no se pidió, la guardada. */
  readUri: string;
  release(): void;
}

/** Fotos de recibos, en la carpeta privada de la app. El movimiento solo guarda el nombre del archivo. */
export interface ReceiptStore {
  /**
   * Toma o elige una foto y la guarda reducida. null si el usuario cancela.
   * `forReading`: deja también una copia más grande, para leer su texto, hasta que se llame a `release`.
   */
  pick(from: 'camara' | 'galeria', options?: { forReading?: boolean }): Promise<PickedPhoto | null>;
  uri(name: string): string;
  /** En base64, para el respaldo. null si el archivo ya no está. */
  read(name: string): Promise<string | null>;
  /** Guarda una foto del respaldo con un nombre nuevo. */
  write(base64: string): Promise<string>;
  /** Borra las que no están en `used` y tienen más de `minAgeMs`. */
  keepOnly(used: ReadonlySet<string>, minAgeMs: number): void;
}
