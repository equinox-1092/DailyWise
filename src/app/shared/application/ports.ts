/** Puertos que usan todos los contextos. */
export interface Clock {
  now(): number;
}

/**
 * Ejecuta varias escrituras de forma atómica. Lo que guarda el usuario va siempre aquí, aunque sea una sola escritura:
 * suelta, caería dentro de la transacción de otro y se perdería si esa falla.
 */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
