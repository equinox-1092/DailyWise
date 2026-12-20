import { DomainError, type DomainErrorCode } from './errors';

/** Dinero en céntimos enteros. Nunca usar decimales para montos. */
export type Cents = number;

/** Tope de un monto que escribe el usuario: S/ 1,000,000. */
export const MAX_AMOUNT_CENTS = 100_000_000;

/** Tope de lo ya guardado (saldos, sumas y montos anteriores al tope actual): S/ 100 millones. */
export const MAX_STORED_CENTS = 10_000_000_000;

/** 10 000 puntos básicos = 100 %. */
export type BasisPoints = number;

/** Regla de un monto: céntimos enteros, mayor que 0 y hasta el tope. undefined si es válido. */
export const amountError = (value: Cents): DomainErrorCode | undefined => (value === 0 ? 'MONTO_INVALIDO' : nonNegativeError(value));

/** Igual, pero 0 es válido (saldos iniciales, colchón, presupuestos sin límite). */
export const nonNegativeError = (value: Cents): DomainErrorCode | undefined => {
  if (value > MAX_AMOUNT_CENTS) return 'MONTO_MUY_ALTO';
  return Number.isSafeInteger(value) && value >= 0 ? undefined : 'MONTO_INVALIDO';
};

export const assertAmount = (value: Cents, field = 'monto'): Cents => {
  const code = amountError(value);
  if (code) throw new DomainError(code, field);
  return value;
};

/** Monto no negativo (saldos iniciales, colchón, presupuestos que pueden ser 0). */
export const assertNonNegative = (value: Cents, field = 'monto'): Cents => {
  const code = nonNegativeError(value);
  if (code) throw new DomainError(code, field);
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
 * Texto de un campo de monto, también a medio escribir ("", "12.") o pegado ("S/ 1,234.50" → "1234.50").
 * null si no es un monto: se rechaza entero. Quitar lo que sobra convertiría "-5" en 5 sin avisar.
 */
export const cleanAmountText = (text: string): string | null => {
  const body = text.trim().replace(/^S\/\.?\s*/i, '');
  const plain = /^\d{1,3}(,\d{3})+(\.\d{0,2})?$/.test(body) ? body.replace(/,/g, '') : body.replace(',', '.');
  return /^\d{0,9}(\.\d{0,2})?$/.test(plain) ? plain : null;
};

/** Convierte el texto de un monto a céntimos. null si está vacío, no es un monto o tiene más de 2 decimales (no se redondea). */
export const parseAmountInput = (text: string): Cents | null => {
  const clean = cleanAmountText(text);
  if (clean === null || !/\d/.test(clean)) return null;
  const [soles, decimals = ''] = clean.split('.');
  return Number(soles) * 100 + Number(decimals.padEnd(2, '0'));
};

/** "12,5" → 1250 puntos básicos. null si no es un porcentaje de 0 a 100 con hasta 2 decimales. */
export const parsePercentInput = (text: string): BasisPoints | null => {
  const plain = text.trim().replace(',', '.');
  const bp = /^\d{1,3}(\.\d{0,2})?$/.test(plain) ? Math.round(Number(plain) * 100) : null;
  return bp !== null && bp <= 10_000 ? bp : null;
};
