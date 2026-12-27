import { parseSoles } from '@/app/features/detections/domain/parsers/amount';
import { cleanText } from '@/app/features/detections/domain/parsers/templates';
import { COUNTERPARTY_MAX, type PendingSource } from '@/app/features/detections/domain/pending-movement';
import type { MovementType, PaymentMethod } from '@/app/features/movements/domain/movement';
import { isValidLocalDate, type LocalDate } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { PhotoText, TextLine } from './text-reader';

export type AmountKind = 'TOTAL' | 'SUBTOTAL' | 'IGV' | 'OTRO';
export interface FoundAmount {
  kind: AmountKind;
  cents: Cents;
}

/** Sitio de un dato en la foto, de 0 a 1. */
export interface Mark {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ReceiptData {
  type: MovementType;
  /** null: hay varios montos y ninguno dice claramente que es el total. */
  amountCents: Cents | null;
  /** Para elegir cuando `amountCents` es null, del más probable al menos. */
  amounts: FoundAmount[];
  /** Local de la boleta, o la otra persona en una captura. */
  place: string | null;
  date: LocalDate | null;
  method: PaymentMethod | null;
  /** De qué app es la captura. null en una boleta. */
  source: PendingSource | null;
  marks: Partial<Record<'place' | 'date' | 'amount', Mark>>;
}

interface TextRow {
  text: string;
  mark: Mark;
}

/** El monto está lejos de su nombre y llega como otra línea: se juntan las que están a la misma altura, de izquierda a derecha. */
export const toRows = ({ lines, width, height }: PhotoText): TextRow[] => {
  // Una foto algo girada mezclaría filas vecinas: se endereza con la inclinación del medio.
  const angles = lines.map((l) => l.angle).sort((a, b) => a - b);
  const tilt = ((angles[Math.floor(angles.length / 2)] ?? 0) * Math.PI) / 180;
  const level = (l: TextLine) => (l.y + l.height / 2) * Math.cos(tilt) - (l.x + l.width / 2) * Math.sin(tilt);
  const rows: { at: number; lines: TextLine[] }[] = [];
  for (const line of [...lines].sort((a, b) => level(a) - level(b))) {
    const last = rows.at(-1);
    const size = Math.min(line.height, last?.lines[0].height ?? 0);
    if (last && level(line) - last.at < size * 0.6) last.lines.push(line);
    else rows.push({ at: level(line), lines: [line] });
  }
  return rows.map(({ lines: parts }) => {
    parts.sort((a, b) => a.x - b.x);
    const x = parts[0].x;
    const y = Math.min(...parts.map((p) => p.y));
    return {
      text: cleanText(parts.map((p) => p.text).join(' '), 200),
      mark: {
        x: x / width,
        y: y / height,
        width: (Math.max(...parts.map((p) => p.x + p.width)) - x) / width,
        height: (Math.max(...parts.map((p) => p.y + p.height)) - y) / height,
      },
    };
  });
};

// ── Montos

/** Con dos decimales, o entero solo si lleva "S/". Ni fechas, ni porcentajes, ni parte de un número más largo. */
const MONEY = /(?:(s\s?\/\.?\s*)|(?<![\d.,]))(\d{1,3}(?:[.,]\d{3})+[.,]\d{2}|\d+[.,]\d{2}|\d+)(?![.,]?\d|\s*%)/gi;

const moneyIn = (text: string): Cents[] =>
  [...text.matchAll(MONEY)].flatMap(([, sign, number]) => (sign || /[.,]\d{2}$/.test(number) ? (parseSoles(number) ?? []) : []));

const IGV = /\b[il1]\.?\s?g\.?\s?v\b|\bimpuesto/i;
const SUBTOTAL = /sub\s?-?t[o0]ta[l1i]|\bgravad|valor (?:de )?venta/i;
const TOTAL = /\bt[o0]ta[l1i]\b|importe a pagar|neto a pagar|monto a pagar/i;
/** Totales que no son lo que se pagó. */
const NOT_TOTAL = /descuento|dscto|ahorr|art[ií]culos|[ií]tems|puntos|exonerad|inafect|gratuit/i;
/** Con cuánto se pagó y el vuelto: son más que el total o no dicen nada de él. */
const TENDER = /vuelto|cambio|efectivo|recibid[oa]|entregad[oa]|redondeo|saldo/i;

const kindOf = (text: string): AmountKind | null => {
  if (SUBTOTAL.test(text)) return 'SUBTOTAL';
  if (IGV.test(text)) return 'IGV';
  if (TOTAL.test(text)) return NOT_TOTAL.test(text) ? null : 'TOTAL';
  return TENDER.test(text) || NOT_TOTAL.test(text) ? null : 'OTRO';
};

const MAX_CHOICES = 3;
const ORDER: AmountKind[] = ['TOTAL', 'SUBTOTAL', 'IGV', 'OTRO'];

interface AmountResult {
  amountCents: Cents | null;
  amounts: FoundAmount[];
  mark?: Mark;
}

const amountOf = (rows: readonly TextRow[]): AmountResult => {
  const found: (FoundAmount & { row: TextRow })[] = [];
  rows.forEach((row, i) => {
    const kind = kindOf(row.text);
    if (!kind) return;
    let from = row;
    let cents = moneyIn(row.text).at(-1);
    // "TOTAL" solo en su fila, con el monto debajo.
    const next = rows[i + 1];
    if (cents === undefined && kind === 'TOTAL' && next && !/\p{L}{3,}/u.test(next.text)) {
      from = next;
      cents = moneyIn(next.text).at(-1);
    }
    if (cents !== undefined) found.push({ kind, cents, row: from });
  });
  const totals = found.filter((f) => f.kind === 'TOTAL');
  const sum = ['SUBTOTAL', 'IGV'].map((kind) => found.find((f) => f.kind === kind)?.cents ?? 0);
  const distinct = [...new Map([...(totals.length > 0 ? totals : found)].map((f) => [f.cents, f])).values()];
  // Lo confirma la cuenta (subtotal más IGV), que diga "a pagar", o que no haya otro.
  const sure = totals.find((f) => /pagar/i.test(f.row.text)) ?? (sum.every(Boolean) ? totals.find((f) => f.cents === sum[0] + sum[1]) : undefined) ?? (distinct.length === 1 ? distinct[0] : undefined);
  if (sure) return { amountCents: sure.cents, amounts: [], mark: sure.row.mark };
  const choices = [...found].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.cents - a.cents).filter((f, i, all) => all.findIndex((x) => x.cents === f.cents) === i);
  return { amountCents: null, amounts: choices.slice(0, MAX_CHOICES).map(({ kind, cents }) => ({ kind, cents })) };
};

// ── Fecha

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'se[pt]', 'oct', 'nov', 'dic'];
const NUMERIC = /(?<!\d)(\d{1,2})\s?[/.-]\s?(\d{1,2})\s?[/.-]\s?(\d{4}|\d{2})(?!\d)/;
const ISO = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/;
const WORDS = new RegExp(String.raw`(?<!\d)(\d{1,2})\s?(?:de\s)?(${MONTHS.join('|')})\p{L}*\.?\s?(?:de(?:l)?\s)?(\d{4})(?!\d)`, 'iu');

const dateIn = (text: string): LocalDate | null => {
  const build = (y: string, m: number, d: string) => {
    const date = `${y.length === 2 ? `20${y}` : y}-${String(m).padStart(2, '0')}-${d.padStart(2, '0')}`;
    return isValidLocalDate(date) ? date : null;
  };
  const iso = ISO.exec(text);
  if (iso) return build(iso[1], Number(iso[2]), iso[3]);
  const words = WORDS.exec(text);
  if (words) return build(words[3], MONTHS.findIndex((m) => new RegExp(`^${m}`, 'i').test(words[2])) + 1, words[1]);
  const numeric = NUMERIC.exec(text);
  return numeric && build(numeric[3], Number(numeric[2]), numeric[1]);
};

/** Una fecha futura es un vencimiento o está mal leída. Primero, la que dice que es la de emisión. */
const dateOf = (rows: readonly TextRow[], today: LocalDate) => {
  const found = rows.flatMap((row) => {
    const date = /venc/i.test(row.text) ? null : dateIn(row.text);
    return date && date <= today && date >= '2000-01-01' ? [{ date, row }] : [];
  });
  return found.find((f) => /fecha|emisi/i.test(f.row.text)) ?? found[0];
};

// ── Lugar y persona

const NOT_A_NAME =
  /\br\.?\s?u\.?\s?c\b|boleta|factura|ticket|electr[oó]nic|comprobante|\b(?:av|jr|ca|calle|psje|mz|urb|lt)\b\.?|tel[eé]?f|cel(?:ular)?\b|www|@|\.com|\.pe\b|fecha|hora|cajer|mesa|mozo|cliente|\bdni\b|sucursal|\d{4,}|bienvenid|gracias|operaci[oó]n|c[oó]digo|destino|mensaje|n[uú]mero|detalle|\bcuenta\b|\bmonto\b/i;
/** "Enviado a: Luis" → "Luis". */
const BEFORE_NAME = /^(?:enviado a|a nombre de|destinatario|titular)\b\s*:?|^(?:para|de|a)\s*:/i;
const COMPANY_TAIL = /[\s,]+(?:s\.?\s?a\.?\s?c\.?|s\.?\s?a\.?|e\.?\s?i\.?\s?r\.?\s?l\.?|s\.?\s?r\.?\s?l\.?)$/i;

/** "BODEGA ROSITA S.A.C." → "Bodega Rosita". Lo que ya mezcla mayúsculas y minúsculas queda igual. */
const nameFrom = (text: string): string | null => {
  const raw = cleanText(text.replace(BEFORE_NAME, '').replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, ''), COUNTERPARTY_MAX).replace(COMPANY_TAIL, '');
  if ((raw.match(/\p{L}/gu) ?? []).length < 3 || NOT_A_NAME.test(raw) || moneyIn(raw).length > 0 || dateIn(raw)) return null;
  return raw === raw.toUpperCase() ? raw.toLowerCase().replace(/(^|[\s.&-])\p{L}/gu, (x) => x.toUpperCase()) : raw;
};

/** El nombre del local va arriba. */
const HEAD_ROWS = 6;

const firstName = (rows: readonly TextRow[]) => {
  for (const row of rows) {
    const name = nameFrom(row.text);
    if (name) return { name, row };
  }
  return undefined;
};

// ── Capturas

/** SUPUESTO: igual que los avisos (detections), estas frases no se verificaron con capturas reales de cada app. */
const RECEIVED = /\bte (?:yape|pline|envi|transfiri|deposit|abon)\p{L}*|\brecibiste\b/iu;
const SENT = /\b(?:yapeaste|plineaste|pagaste|enviaste|transferiste)\b|\b(?:yapeo|plin|pago|env[ií]o|transferencia|operaci[oó]n) (?:realizad|exitos)[oa]\b/iu;

const parseCapture = (rows: readonly TextRow[], at: number): Pick<ReceiptData, 'type' | 'amountCents' | 'amounts' | 'place' | 'source' | 'method'> & { nameRow?: TextRow; amountRow?: TextRow } => {
  const all = rows.map((r) => r.text).join('\n');
  // La billetera de destino también se nombra: manda la que dice qué pasó.
  const said = /yape/i.test(rows[at].text) ? 'YAPE' : /plin/i.test(rows[at].text) ? 'PLIN' : null;
  const source: PendingSource = said ?? (/yape/i.test(all) ? 'YAPE' : /\bplin\b/i.test(all) ? 'PLIN' : 'BANCO');
  const amountRow = rows.slice(at).find((r) => moneyIn(r.text).length > 0) ?? rows.find((r) => moneyIn(r.text).length > 0);
  const start = Math.max(at, amountRow ? rows.indexOf(amountRow) : at) + 1;
  // En "Rosa M. te yapeó" el nombre está en la misma frase.
  const inline = RECEIVED.exec(rows[at].text);
  const before = inline && inline.index > 0 ? nameFrom(rows[at].text.slice(0, inline.index)) : null;
  const named = before ? { name: before, row: rows[at] } : (firstName(rows.slice(start, start + 4)) ?? firstName(rows.slice(at + 1, start)));
  return {
    type: RECEIVED.test(rows[at].text) ? 'INGRESO' : 'GASTO',
    amountCents: amountRow ? moneyIn(amountRow.text)[0] : null,
    amounts: [],
    place: named?.name ?? null,
    source,
    method: source === 'BANCO' ? 'DEBITO' : 'YAPE_PLIN',
    nameRow: named?.row,
    amountRow,
  };
};

const CARD = /tarjeta|visa|master\s?card|amex|american express|diners/i;

const methodOf = (rows: readonly TextRow[]): PaymentMethod | null => {
  for (const { text } of rows) {
    if (CARD.test(text) && /cr[eé]dito/i.test(text)) return 'CREDITO';
    if (CARD.test(text) && /d[eé]bito/i.test(text)) return 'DEBITO';
    if (/\byape\b|\bplin\b/i.test(text)) return 'YAPE_PLIN';
    if (/\befectivo\b|\bvuelto\b/i.test(text)) return 'EFECTIVO';
  }
  return null;
};

/** Función pura: texto de la foto → datos de un movimiento. Lo que no se lee queda en null; nada se inventa. */
export const parseReceipt = (photo: PhotoText, today: LocalDate): ReceiptData => {
  const rows = toRows(photo).filter((r) => r.text !== '');
  const date = dateOf(rows, today);
  const at = rows.findIndex((r) => RECEIVED.test(r.text) || SENT.test(r.text));
  if (at >= 0) {
    const { nameRow, amountRow, ...data } = parseCapture(rows, at);
    return { ...data, date: date?.date ?? null, marks: { place: nameRow?.mark, date: date?.row.mark, amount: amountRow?.mark } };
  }
  const { mark, ...money } = amountOf(rows);
  const head = firstName(rows.slice(0, HEAD_ROWS));
  return {
    type: 'GASTO',
    ...money,
    place: head?.name ?? null,
    date: date?.date ?? null,
    method: methodOf(rows),
    source: null,
    marks: { place: head?.row.mark, date: date?.row.mark, amount: mark },
  };
};
