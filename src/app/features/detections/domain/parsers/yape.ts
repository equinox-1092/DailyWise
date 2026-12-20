import { extract, type Parser, template } from './templates';

/**
 * SUPUESTO: reemplazar con texto real. Ninguna de estas frases se verificó contra la app de Yape.
 * Para ajustarlas, pega un aviso real en el simulador (Ajustes, solo en desarrollo) y edita la línea que corresponda.
 */
const TEMPLATES = [
  template('INGRESO', String.raw`(?:^|[.!]\s*){nombre} te (?:yape[oó]|envi[oó])(?: un (?:pago|yape))?(?: por| de)? {monto}`),
  template('INGRESO', String.raw`\brecibiste(?: un (?:pago|yape))?(?: por| de)? {monto}(?: de {nombre}{fin})?`),
  template('GASTO', String.raw`\b(?:yapeaste|pagaste|enviaste) {monto}(?: (?:a|en) {nombre}{fin})?(?:.{0,20}?(?:mensaje|motivo):? {motivo})?`),
  template(null, String.raw`\byape(?: exitoso)?(?: por| de)? {monto}`),
];

export const parseYape: Parser = (text) => {
  const found = extract(text, TEMPLATES);
  return found && { source: 'YAPE', ...found };
};
