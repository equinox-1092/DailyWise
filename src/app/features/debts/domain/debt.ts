import { isValidLocalDate, type LocalDate } from '@/app/shared/domain/calendar';
import type { Payment } from '@/app/shared/domain/due';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';

export type DebtDirection = 'ME_DEBEN' | 'DEBO';
export const DEBT_DIRECTIONS: readonly DebtDirection[] = ['ME_DEBEN', 'DEBO'];
export const PERSON_MAX = 40;

export interface DebtDraft {
  direction: DebtDirection;
  person: string;
  amountCents: Cents;
  dueDate: LocalDate | null;
  /** El dinero se movió al registrarla. false: ya estaba descontado (o recibido) desde antes. */
  movesCash: boolean;
  /** De qué cuenta salió o a cuál entró. Sin dato: la principal. */
  accountId?: number | null;
}

export interface Debt extends DebtDraft {
  id: number;
  createdOn: LocalDate;
  /** Se dio por terminada sin pagarse completa. El saldo queda como está. */
  closedOn: LocalDate | null;
}

export interface DebtView extends Debt {
  payments: Payment[];
  paidCents: Cents;
  /** 0 si se pagó completa o se cerró. */
  pendingCents: Cents;
}

export const validateDebt = (draft: DebtDraft): DebtDraft => {
  assertAmount(draft.amountCents);
  if (!DEBT_DIRECTIONS.includes(draft.direction)) throw new DomainError('OPCION_INVALIDA', 'tipo');
  const person = draft.person.trim();
  if (!person) throw new DomainError('NOMBRE_REQUERIDO', 'persona');
  if (person.length > PERSON_MAX) throw new DomainError('TEXTO_MUY_LARGO', 'persona');
  if (draft.dueDate !== null && !isValidLocalDate(draft.dueDate)) throw new DomainError('FECHA_INVALIDA', 'fecha');
  if (draft.dueDate !== null && draft.dueDate < '2000-01-01') throw new DomainError('FECHA_ANTIGUA', 'fecha');
  return { ...draft, person };
};

export const viewDebt = (debt: Debt, payments: Payment[]): DebtView => {
  const paidCents = payments.reduce((sum, p) => sum + p.amountCents, 0);
  return { ...debt, payments, paidCents, pendingCents: debt.closedOn ? 0 : Math.max(0, debt.amountCents - paidCents) };
};
