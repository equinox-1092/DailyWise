import { SECURITY_WORDS } from './security-words';

const WORDS = new RegExp(String.raw`(?:^|[^\p{L}])(?:${SECURITY_WORDS.map((w) => w.replace('*', String.raw`\p{L}*`)).join('|')})(?!\p{L})`, 'u');

/** Números que se sabe que no son un código: montos en soles, fechas con barras y horas. */
const KNOWN_NUMBERS = /s\/\.?\s*\d[\d.,]*|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{1,2}:\d{2}/g;
/** Cifras seguidas o separadas de a una por un espacio o guion: "123456", "123-456", "1 2 3 4". */
const DIGITS = /\p{Nd}(?:[ -]?\p{Nd})*/gu;

const codeLength = (digits: string) => digits.length >= 4 && digits.length <= 8;

/**
 * true si el texto puede ser un aviso de seguridad o llevar un código. Ante la duda, true: es preferible perder un
 * pendiente que leer un dato sensible. Recibe el texto completo, sin recortar.
 */
export const isSensitive = (raw: string): boolean => {
  // Sin tildes ni caracteres invisibles, que podrían partir una palabra.
  const text = raw.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '').replace(/\s+/g, ' ').toLowerCase();
  if (WORDS.test(text)) return true;
  const runs = text.replace(KNOWN_NUMBERS, 'x').match(DIGITS) ?? [];
  return runs.some((run) => codeLength(run.replace(/[ -]/g, '')) || run.split(/[ -]/).some(codeLength));
};
