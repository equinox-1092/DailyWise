import type { MovementType } from '@/app/features/movements/domain/movement';
import { COUNTERPARTY_MAX, type DetectedPayment, REASON_MAX } from '../pending-movement';
import { AMOUNT, parseSoles } from './amount';

/** Función pura: texto de la notificación → datos, o null si no es un pago. */
export type Parser = (text: string) => DetectedPayment | null;

/** Una forma de decir "hubo un pago". `type: null` si la frase no aclara si entra o sale dinero. */
interface Template {
  type: MovementType | null;
  pattern: RegExp;
}

const PIECES: Record<string, string> = {
  monto: AMOUNT,
  nombre: String.raw`(?<nombre>[^.!:;]{1,80}?)`,
  motivo: String.raw`(?<motivo>[^.!]{1,120})`,
  /** Donde termina un nombre. */
  fin: String.raw`(?=\s*(?:[.!,;]|$|con motivo|motivo|mensaje|el \d|desde|por S\/))`,
};

/** Arma la expresión: `{monto}`, `{nombre}`, `{motivo}` y `{fin}` son las piezas de arriba. */
export const template = (type: MovementType | null, source: string): Template => ({
  type,
  pattern: new RegExp(source.replace(/\{(monto|nombre|motivo|fin)\}/g, (_, name: string) => PIECES[name]), 'i'),
});

const MAX_TEXT = 500;
/** Promociones, solicitudes y operaciones que no se hicieron: mencionan montos, pero no son pagos. */
const NOT_A_PAYMENT = /promo|descuento|sorteo|cashback|gana hasta|rechazad|no se (?:pudo|realizó|completó)|fallid|anulad|cancelad|solicit|te pid(?:e|ió)|por vencer|vence/i;
/** Números de cuenta, teléfonos y códigos. */
const LONG_NUMBER = /\d[\d\s-]{4,}\d/;

/** Sin caracteres de control ni invisibles, en una línea y con un largo máximo. */
export const cleanText = (text: string, max: number): string =>
  Array.from(text.normalize('NFC').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim())
    .slice(0, max)
    .join('')
    .trim();

const field = (value: string | undefined, max: number): string | null => {
  const clean = cleanText(value ?? '', max);
  return clean && !LONG_NUMBER.test(clean) ? clean : null;
};

export const extract = (raw: string, templates: readonly Template[]): Omit<DetectedPayment, 'source'> | null => {
  const text = cleanText(raw, MAX_TEXT);
  for (const { type, pattern } of templates) {
    const groups = pattern.exec(text)?.groups;
    if (!groups) continue;
    const { monto, nombre, motivo } = groups;
    // El nombre y el motivo los escribe otra persona: "Promo Market" no convierte el pago en una promoción.
    const rest = [nombre, motivo].reduce<string>((out, part) => (part ? out.replace(part, ' ') : out), text);
    if (NOT_A_PAYMENT.test(rest)) return null;
    const amountCents = parseSoles(monto);
    return amountCents === null ? null : { amountCents, type, counterparty: field(nombre, COUNTERPARTY_MAX), reason: field(motivo, REASON_MAX) };
  }
  return null;
};
