import { DomainError } from './errors';

/** Dinero en céntimos enteros. Nunca usar decimales para montos. */
export type Cents = number;

/** Tope de seguridad: S/ 100 millones. */
export const MAX_AMOUNT_CENTS = 10_000_000_000;

/** 10 000 puntos básicos = 100 %. */
export type BasisPoints = number;

export const isValidAmount = (value: Cents): boolean =>
  Number.isSafeInteger(value) && value > 0 && value <= MAX_AMOUNT_CENTS;

export const assertAmount = (value: Cents, field = 'monto'): Cents => {
  if (!isValidAmount(value)) throw new DomainError('MONTO_INVALIDO', field);
  return value;
};

/** Monto no negativo (saldos iniciales, colchón, presupuestos que pueden ser 0). */
export const assertNonNegative = (value: Cents, field = 'monto'): Cents => {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_AMOUNT_CENTS) {
    throw new DomainError('MONTO_INVALIDO', field);
  }
  return value;
};

/** Porcentaje redondeado hacia abajo al céntimo. */
export const percentOf = (amount: Cents, bp: BasisPoints): Cents =>
  Math.floor((amount * bp) / 10_000);

/** Qué porcentaje (en puntos básicos) representa `part` de `whole`. */
export const basisPointsOf = (part: Cents, whole: Cents): BasisPoints =>
  whole <= 0 ? 0 : Math.round((part * 10_000) / whole);

export const assertBasisPoints = (bp: BasisPoints): BasisPoints => {
  if (!Number.isInteger(bp) || bp < 0 || bp > 10_000) throw new DomainError('PORCENTAJE_INVALIDO');
  return bp;
};

/**
 * Convierte el texto del teclado ("12", "12.5", "12,50") a céntimos.
 * Devuelve null si no es un número válido con máximo 2 decimales.
 */
export const parseAmountInput = (text: string): Cents | null => {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d{1,9}(\.\d{0,2})?$/.test(normalized)) return null;
  const [soles, decimals = ''] = normalized.split('.');
  return Number(soles) * 100 + Number(decimals.padEnd(2, '0'));
};
