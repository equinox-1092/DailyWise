import type { MovementType } from '@/app/features/movements/domain/movement';
import type { DetectedPayment } from './pending-movement';

export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
const SAME_MS = 60 * 1000;

/** Texto del que sale la huella. La hora se compara aparte: un hash no dice si dos momentos están cerca. */
export const fingerprintText = (p: DetectedPayment): string =>
  [p.source, p.amountCents, (p.counterparty ?? '').toLocaleLowerCase('es')].join('|');

export interface SeenPayment {
  fingerprint: string;
  notifiedAt: number;
  type: MovementType | null;
}

/**
 * `REPETIDO`: misma huella con menos de un minuto de diferencia; es el mismo aviso otra vez y se ignora.
 * `POSIBLE`: mismo monto en 10 minutos (dos pasajes, o Yape y el banco avisando del mismo pago). Se guarda con una marca,
 * porque ignorarlo perdería un pago real.
 */
export const duplicateOf = (next: SeenPayment, seen: readonly SeenPayment[]): 'REPETIDO' | 'POSIBLE' | null => {
  const gap = (s: SeenPayment) => Math.abs(s.notifiedAt - next.notifiedAt);
  if (seen.some((s) => s.fingerprint === next.fingerprint && gap(s) < SAME_MS)) return 'REPETIDO';
  const opposite = (s: SeenPayment) => s.type !== null && next.type !== null && s.type !== next.type;
  return seen.some((s) => gap(s) <= DUPLICATE_WINDOW_MS && !opposite(s)) ? 'POSIBLE' : null;
};
