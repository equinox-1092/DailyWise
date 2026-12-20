/** Contraseñas equivocadas seguidas de un usuario y cuándo fue la última. */
export interface Attempts {
  fails: number;
  at: number;
}

const FREE_ATTEMPTS = 5;
const FIRST_WAIT_MS = 30_000;
const MAX_WAIT_MS = 15 * 60_000;

/** Lo que falta para poder probar otra vez. La espera se duplica con cada fallo, hasta 15 minutos. */
export const remainingWait = ({ fails, at }: Attempts, now: number): number =>
  fails < FREE_ATTEMPTS ? 0 : Math.max(0, at + Math.min(MAX_WAIT_MS, FIRST_WAIT_MS * 2 ** (fails - FREE_ATTEMPTS)) - now);
