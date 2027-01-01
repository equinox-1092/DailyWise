import { limaToday } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { MovementDraft, MovementType, Necessity, PaymentMethod } from '@/app/features/movements/domain/movement';

export type PendingSource = 'YAPE' | 'PLIN' | 'BANCO';

export const COUNTERPARTY_MAX = 60;
export const REASON_MAX = 80;
/** Pasado este tiempo se ofrece descartarlos en bloque. */
export const OLD_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

/** Lo único que se conserva de una notificación. */
export interface DetectedPayment {
  source: PendingSource;
  amountCents: Cents;
  /** null: no quedó claro si entra o sale dinero. Lo decide el usuario. */
  type: MovementType | null;
  counterparty: string | null;
  reason: string | null;
}

/** Aún no es un movimiento: no cuenta en el presupuesto, las rachas, las metas ni los totales. */
export interface PendingMovement extends DetectedPayment {
  id: number;
  notifiedAt: number;
  /** Hay otro del mismo monto muy cerca en el tiempo. */
  possibleDuplicate: boolean;
  /** Cuántas veces se reabrió. Va en la clave del movimiento: confirmar tras deshacer crea uno nuevo. */
  attempt: number;
}

/** Lo que se eligió la última vez con la misma contraparte. */
export interface Suggestion {
  categoryId: number | null;
  necessity: Necessity | null;
  paymentMethod: PaymentMethod;
  cardId: number | null;
}

/** Un movimiento a medio completar. */
export type PendingDraft = Omit<MovementDraft, 'type'> & { type: MovementType | null };
export type MissingField = 'monto' | 'tipo' | 'categoria' | 'necesidad' | 'fecha';

export const defaultMethod = (source: PendingSource): PaymentMethod => (source === 'BANCO' ? 'DEBITO' : 'YAPE_PLIN');

export const draftFrom = (p: PendingMovement, s: Suggestion): PendingDraft => ({
  type: p.type,
  amountCents: p.amountCents,
  date: limaToday(p.notifiedAt),
  categoryId: s.categoryId,
  description: '',
  place: p.counterparty ?? '',
  paymentMethod: s.paymentMethod,
  cardId: s.cardId,
  necessity: s.necessity,
  notes: p.reason ?? '',
  fixedOccurrenceId: null,
});

export const missingFields = (d: PendingDraft): MissingField[] => {
  const missing: MissingField[] = [];
  if (!(d.amountCents > 0)) missing.push('monto');
  if (d.type === null) missing.push('tipo');
  if (d.type !== 'INGRESO' && d.categoryId === null) missing.push('categoria');
  if (d.type !== 'INGRESO' && d.necessity === null) missing.push('necesidad');
  if (!d.date) missing.push('fecha');
  return missing;
};

/** null mientras falte algo. El resto lo valida `validateMovement`, igual que en un registro manual. */
export const completeDraft = (d: PendingDraft): MovementDraft | null => {
  if (d.type === null || missingFields(d).length > 0) return null;
  return d.type === 'INGRESO' ? { ...d, type: d.type, categoryId: null, necessity: null } : { ...d, type: d.type };
};

export const isOld = (p: Pick<PendingMovement, 'notifiedAt'>, now: number): boolean => now - p.notifiedAt > OLD_AFTER_MS;
