import {
  addDays,
  addMonths,
  dateInMonth,
  dayOfMonth,
  diffDays,
  endOfMonth,
  isValidLocalDate,
  type LocalDate,
  maxDate,
  minDate,
  type MonthKey,
  monthOf,
  startOfMonth,
  startOfWeek,
} from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';

export type FixedFrequency = 'SEMANAL' | 'MENSUAL' | 'ANUAL';

export interface FixedSchedule {
  frequency: FixedFrequency;
  /** Primer vencimiento. Define el día de la semana (SEMANAL) o del año (ANUAL). null en MENSUAL, que usa `dueDay`. */
  anchorDate: LocalDate | null;
  /** Último día en que puede vencer. null: sin fin. */
  endDate: LocalDate | null;
}

export const MONTHLY: FixedSchedule = { frequency: 'MENSUAL', anchorDate: null, endDate: null };

export interface FixedPayment extends FixedSchedule {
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

/** Sin frecuencia es mensual y sin fin, como los de la configuración inicial. */
export type FixedPaymentDraft = Omit<FixedPayment, 'id' | 'active' | keyof FixedSchedule> & Partial<FixedSchedule>;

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

export const validateFixedPayment = (draft: FixedPaymentDraft): FixedPaymentDraft & FixedSchedule => {
  const name = draft.name.trim();
  if (!name) throw new DomainError('NOMBRE_REQUERIDO', 'nombre');
  if (name.length > FIXED_NAME_MAX) throw new DomainError('TEXTO_MUY_LARGO', 'nombre');
  assertAmount(draft.amountCents);
  const { frequency, endDate, ...schedule } = { ...MONTHLY, ...draft };
  if (!['SEMANAL', 'MENSUAL', 'ANUAL'].includes(frequency)) throw new DomainError('OPCION_INVALIDA', 'frecuencia');
  const anchorDate = frequency === 'MENSUAL' ? null : schedule.anchorDate;
  if (frequency !== 'MENSUAL' && (anchorDate === null || !isValidLocalDate(anchorDate))) throw new DomainError('FECHA_INVALIDA', 'vencimiento');
  if (endDate !== null && !isValidLocalDate(endDate)) throw new DomainError('FECHA_INVALIDA', 'fin');
  if (endDate !== null && anchorDate !== null && endDate < anchorDate) throw new DomainError('FECHA_FIN', 'fin');
  const dueDay = anchorDate === null ? draft.dueDay : dayOfMonth(anchorDate);
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw new DomainError('DIA_INVALIDO', 'vencimiento');
  }
  if (!Number.isInteger(draft.remindDaysBefore) || draft.remindDaysBefore < 0 || draft.remindDaysBefore > 15) {
    throw new DomainError('DIA_INVALIDO', 'recordatorio');
  }
  return { ...draft, name, dueDay, frequency, anchorDate, endDate };
};

/** Fechas de vencimiento de un pago entre dos meses (inclusive). */
export const dueDatesBetween = (
  payment: Pick<FixedPayment, 'dueDay' | 'startMonth'> & Partial<FixedSchedule>,
  fromMonth: MonthKey,
  toMonth: MonthKey,
): LocalDate[] => {
  const { dueDay, startMonth, frequency, anchorDate, endDate } = { ...MONTHLY, ...payment };
  const firstMonth = fromMonth < startMonth ? startMonth : fromMonth;
  const last = endDate === null ? endOfMonth(toMonth) : minDate(endDate, endOfMonth(toMonth));
  const dates: LocalDate[] = [];
  if (frequency === 'SEMANAL' && anchorDate !== null) {
    const from = maxDate(anchorDate, startOfMonth(firstMonth));
    const first = addDays(anchorDate, Math.ceil(diffDays(anchorDate, from) / 7) * 7);
    for (let date = first; date <= last; date = addDays(date, 7)) dates.push(date);
    return dates;
  }
  for (let month = firstMonth; month <= toMonth; month = addMonths(month, 1)) {
    if (frequency === 'ANUAL' && anchorDate !== null && (month < monthOf(anchorDate) || month.slice(5) !== anchorDate.slice(5, 7))) continue;
    const date = dateInMonth(month, dueDay);
    if (date <= last) dates.push(date);
  }
  return dates;
};

/** Un vencimiento por crear. No se crea si el pago ya tiene otro entre `from` y `to`. */
export interface NewOccurrence {
  fixedPaymentId: number;
  dueDate: LocalDate;
  amountCents: Cents;
  from: LocalDate;
  to: LocalDate;
}

/** Uno por semana o por mes: cambiar el día de un pago que ya se pagó no lo cobra otra vez. */
export const newOccurrence = (payment: Pick<FixedPayment, 'id' | 'amountCents' | 'frequency'>, dueDate: LocalDate): NewOccurrence => {
  const weekly = payment.frequency === 'SEMANAL';
  return {
    fixedPaymentId: payment.id,
    dueDate,
    amountCents: payment.amountCents,
    from: weekly ? startOfWeek(dueDate) : startOfMonth(monthOf(dueDate)),
    to: weekly ? addDays(startOfWeek(dueDate), 6) : endOfMonth(monthOf(dueDate)),
  };
};

/** Próximo vencimiento desde `today`. null si el pago ya terminó. */
export const nextDueDate = (payment: Parameters<typeof dueDatesBetween>[0], today: LocalDate): LocalDate | null => {
  const month = monthOf(today);
  // Hasta 13 meses: el primer vencimiento puede estar a 366 días.
  return dueDatesBetween(payment, month, addMonths(month, 13)).find((date) => date >= today) ?? null;
};

/** Lo que pesa al mes, en promedio. */
export const monthlyCents = ({ amountCents, frequency }: Pick<FixedPayment, 'amountCents' | 'frequency'>): Cents => {
  if (frequency === 'SEMANAL') return Math.round((amountCents * 52) / 12);
  return frequency === 'ANUAL' ? Math.round(amountCents / 12) : amountCents;
};
