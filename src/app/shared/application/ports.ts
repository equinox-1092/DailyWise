/** Puertos que usan todos los contextos. */
export interface Clock {
  now(): number;
}

/** Ejecuta varias escrituras de forma atómica. */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
