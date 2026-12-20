import { amountError, type Cents } from '@/app/shared/domain/money';

/**
 * Monto en soles dentro de una frase. No acepta "S/ 1 234.50": leería 1.
 * Las negaciones del final impiden que la expresión se conforme con una parte del número.
 */
export const AMOUNT = String.raw`S\/\.?\s*(?<monto>\d[\d.,]*)(?![\d.,])(?!\s\d{3}(?!\d))`;

/** "1,234.50", "1.234,50", "15", "15,5" → céntimos. null si no es un monto claro o está fuera del rango permitido. */
export const parseSoles = (raw: string): Cents | null => {
  const text = raw.replace(/[.,]+$/, '');
  // Con un solo separador y tres cifras detrás son miles: los soles no tienen tres decimales.
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(text) ?? /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(text);
  if (!m) return null;
  const cents = Number(m[1].replace(/[.,]/g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return amountError(cents) ? null : cents;
};
