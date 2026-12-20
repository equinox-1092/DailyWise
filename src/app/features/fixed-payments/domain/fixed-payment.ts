import { addMonths, dateInMonth, type LocalDate, type MonthKey } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';

export interface FixedPayment {
  id: number;
  name: string;
  amountCents: Cents;
  categoryId: number;
  /** Día de vencimiento mensual; 31 = fin de mes. */
  dueDay: number;
  remindDaysBefore: number;
  active: boolean;
  /** Primer mes en que existe. */
  startMonth: MonthKey;
}

export const FIXED_NAME_MAX = 40;

export type FixedPaymentDraft = Omit<FixedPayment, 'id' | 'active'>;

/** Vencimiento concreto de un pago fijo en un periodo (mes). */
export interface FixedOccurrence {
  id: number;
  fixedPaymentId: number;
  name: string;
  dueDate: LocalDate;
  /** Monto reservado. */
  amountCents: Cents;
  paidMovementId: number | null;
  paidDate: LocalDate | null;
  /** Marcado como pagado sin movimiento (por ejemplo, antes de usar la app). */
  paidOutsideApp: boolean;
}

export const isPaid = (o: Pick<FixedOccurrence, 'paidDate'>): boolean => o.paidDate !== null;

export const validateFixedPayment = (draft: FixedPaymentDraft): FixedPaymentDraft => {
  const name = draft.name.trim();
  if (!name) throw new DomainError('NOMBRE_REQUERIDO', 'nombre');
  if (name.length > FIXED_NAME_MAX) throw new DomainError('TEXTO_MUY_LARGO', 'nombre');
  assertAmount(draft.amountCents);
  if (!Number.isInteger(draft.dueDay) || draft.dueDay < 1 || draft.dueDay > 31) {
    throw new DomainError('DIA_INVALIDO', 'vencimiento');
  }
  if (!Number.isInteger(draft.remindDaysBefore) || draft.remindDaysBefore < 0 || draft.remindDaysBefore > 15) {
    throw new DomainError('DIA_INVALIDO', 'recordatorio');
  }
  return { ...draft, name };
};

/** Fechas de vencimiento de un pago entre dos meses (inclusive). */
export const dueDatesBetween = (
  payment: Pick<FixedPayment, 'dueDay' | 'startMonth'>,
  fromMonth: MonthKey,
  toMonth: MonthKey,
): LocalDate[] => {
  const dates: LocalDate[] = [];
  let month = fromMonth < payment.startMonth ? payment.startMonth : fromMonth;
  while (month <= toMonth) {
    dates.push(dateInMonth(month, payment.dueDay));
    month = addMonths(month, 1);
  }
  return dates;
};
