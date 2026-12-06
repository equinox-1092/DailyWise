import { type LocalDate, type MonthKey, addMonths, dayOfMonth, monthOf } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';

/** Sin ingresos en el mes no hay meta que cumplir: el mes no cuenta como cumplido. */
export type MonthOutcome = 'CUMPLIDO' | 'NO_CUMPLIDO' | 'SIN_INGRESOS';

export const monthOutcome = (m: { incomeCents: Cents; savedCents: Cents; targetCents: Cents }): MonthOutcome => {
  if (m.incomeCents <= 0) return 'SIN_INGRESOS';
  return m.savedCents >= m.targetCents ? 'CUMPLIDO' : 'NO_CUMPLIDO';
};

export const nextMonthlyStreak = (previous: number, outcome: MonthOutcome): number =>
  outcome === 'CUMPLIDO' ? previous + 1 : 0;

/** Un mes empezado a la mitad no se exige completo: la racha mensual empieza el primer mes entero. */
export const firstMonthForMonthlyStreak = (openingDate: LocalDate): MonthKey =>
  dayOfMonth(openingDate) === 1 ? monthOf(openingDate) : addMonths(monthOf(openingDate), 1);
