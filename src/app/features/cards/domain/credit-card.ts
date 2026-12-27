import { addMonths, dateInMonth, type LocalDate, monthOf } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertNonNegative, type Cents } from '@/app/shared/domain/money';

export const CARD_NAME_MAX = 40;
export const INSTALLMENTS_MAX = 60;

/** El nombre no lleva ningún dígito: así nadie guarda aquí el número de su tarjeta, ni completo ni en partes. */
export const withoutDigits = (text: string): string => text.replace(/\p{Nd}/gu, '');

export interface CardDraft {
  name: string;
  /** Día del mes en que cierra el estado de cuenta. 31 = fin de mes. */
  closingDay: number;
  dueDay: number;
  /** Lo que ya se debía al agregarla. Toca en la primera fecha de pago. */
  openingCents: Cents;
}

export interface CreditCard extends CardDraft {
  id: number;
  createdOn: LocalDate;
  archived: boolean;
}

export interface CardPurchase {
  cardId: number;
  date: LocalDate;
  amountCents: Cents;
  installments: number;
}

export interface CardDue {
  dueDate: LocalDate;
  amountCents: Cents;
  /** Lo que falta pagar. */
  pendingCents: Cents;
}

export const validateCard = (draft: CardDraft): CardDraft => {
  const name = draft.name.trim();
  if (!name) throw new DomainError('NOMBRE_REQUERIDO', 'nombre');
  if (withoutDigits(name) !== name) throw new DomainError('NOMBRE_CON_NUMEROS', 'nombre');
  if (name.length > CARD_NAME_MAX) throw new DomainError('TEXTO_MUY_LARGO', 'nombre');
  for (const [field, day] of [['cierre', draft.closingDay], ['pago', draft.dueDay]] as const) {
    if (!Number.isInteger(day) || day < 1 || day > 31) throw new DomainError('DIA_INVALIDO', field);
  }
  assertNonNegative(draft.openingCents);
  return { ...draft, name };
};

/** El primer día `day` del mes en `from` o después. */
const nextOn = (day: number, from: LocalDate): LocalDate => {
  const date = dateInMonth(monthOf(from), day);
  return date >= from ? date : dateInMonth(addMonths(monthOf(from), 1), day);
};

/** Cierre en el que entra una compra. La del mismo día del cierre entra en ese. */
export const closingFor = (card: Pick<CardDraft, 'closingDay'>, date: LocalDate): LocalDate => nextOn(card.closingDay, date);

/** Cuándo se paga lo que entró en ese cierre. */
export const dueAfter = (card: Pick<CardDraft, 'dueDay'>, closing: LocalDate): LocalDate => {
  const date = dateInMonth(monthOf(closing), card.dueDay);
  return date > closing ? date : dateInMonth(addMonths(monthOf(closing), 1), card.dueDay);
};

/** Cuota de una compra. Los céntimos que no se pueden repartir van en la primera, así la suma es exacta. */
export const installmentCents = (amountCents: Cents, installments: number, index = 0): Cents => {
  const base = Math.floor(amountCents / installments);
  return index === 0 ? amountCents - base * (installments - 1) : base;
};

/**
 * Cuánto toca en cada fecha de pago. Lo pagado cubre primero lo más antiguo; si sobra, queda a favor de lo siguiente.
 * shortcut: sin intereses ni comisiones, porque cada banco los calcula distinto. El usuario los registra como un gasto más.
 */
export const cardDues = (card: CreditCard, purchases: readonly Omit<CardPurchase, 'cardId'>[], paidCents: Cents): CardDue[] => {
  const byDate = new Map<LocalDate, Cents>();
  const charge = (date: LocalDate, cents: Cents) => byDate.set(date, (byDate.get(date) ?? 0) + cents);
  if (card.openingCents > 0) charge(nextOn(card.dueDay, card.createdOn), card.openingCents);
  // Las fechas de cada mes se calculan una vez: con cientos de compras en cuotas, repetirlas era lo más lento al abrir la app.
  const months = new Map<number, { closing: LocalDate; due: LocalDate }>();
  const cycle = (index: number) => {
    const known = months.get(index);
    if (known) return known;
    const closing = dateInMonth(addMonths('0000-01', index), card.closingDay);
    const dates = { closing, due: dueAfter(card, closing) };
    months.set(index, dates);
    return dates;
  };
  for (const p of purchases) {
    const month = Number(p.date.slice(0, 4)) * 12 + Number(p.date.slice(5, 7)) - 1;
    const first = p.date <= cycle(month).closing ? month : month + 1;
    for (let i = 0; i < p.installments; i += 1) charge(cycle(first + i).due, installmentCents(p.amountCents, p.installments, i));
  }
  let left = paidCents;
  return [...byDate]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([dueDate, amountCents]) => {
      const covered = Math.min(left, amountCents);
      left -= covered;
      return { dueDate, amountCents, pendingCents: amountCents - covered };
    });
};
