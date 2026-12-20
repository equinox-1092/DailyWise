import { extract, type Parser, template } from './templates';

/**
 * SUPUESTO: reemplazar con texto real. Ninguna de estas frases se verificó contra BCP, BBVA, Interbank ni Scotiabank.
 * Plin avisa desde la app del banco, así que solo se distingue porque el texto lo nombra.
 */
const TEMPLATES = [
  template('INGRESO', String.raw`(?:^|[.!]\s*){nombre} te (?:pline[oó]|envi[oó]|transfiri[oó])(?: un (?:pago|plin))?(?: por| de)? {monto}`),
  template('INGRESO', String.raw`\b(?:recibiste|te abonaron)(?: (?:un (?:pago|plin|abono)|una transferencia))?(?: por| de)? {monto}(?: de {nombre}{fin})?`),
  template('GASTO', String.raw`\b(?:plineaste|pagaste|enviaste|transferiste) {monto}(?: con plin)?(?: (?:a|en) {nombre}{fin})?`),
  template('GASTO', String.raw`\b(?:consumo|compra|retiro)(?: con tu tarjeta)?(?: por| de)? {monto}(?: en {nombre}{fin})?`),
  template(null, String.raw`\b(?:operaci[oó]n|transferencia|movimiento|plin)(?: exitos[oa]| realizad[oa])?(?: por| de)? {monto}`),
];

const PLIN = /\bplin(?:easte|e[oó])?(?!\p{L})/iu;

export const parseBank: Parser = (text) => {
  const found = extract(text, TEMPLATES);
  return found && { source: PLIN.test(text) ? 'PLIN' : 'BANCO', ...found };
};
