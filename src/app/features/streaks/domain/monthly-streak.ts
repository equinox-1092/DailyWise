import { type LocalDate, type MonthKey, addMonths, dayOfMonth, monthOf } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';

export type MonthOutcome = 'CUMPLIDO' | 'NO_CUMPLIDO' | 'SIN_INGRESOS';

/**
 * Cumple quien ahorró su meta, también en un mes sin ingresos. Con una meta de 0 no hay nada que cumplir: null, y la racha
 * mensual ni sube ni se corta. `savedCents`: cuánto creció el ahorro en el mes.
 */
export const monthOutcome = (m: { incomeCents: Cents; savedCents: Cents; targetCents: Cents }): MonthOutcome | null => {
  if (m.incomeCents <= 0) return m.savedCents > 0 && m.savedCents >= m.targetCents ? 'CUMPLIDO' : 'SIN_INGRESOS';
  if (m.targetCents <= 0) return null;
  return m.savedCents >= m.targetCents ? 'CUMPLIDO' : 'NO_CUMPLIDO';
};

export const nextMonthlyStreak = (previous: number, outcome: MonthOutcome | null): number => {
  if (outcome === null) return previous;
  return outcome === 'CUMPLIDO' ? previous + 1 : 0;
};

/** Un mes empezado a la mitad no se exige completo: la racha mensual empieza el primer mes entero. */
export const firstMonthForMonthlyStreak = (openingDate: LocalDate): MonthKey =>
  dayOfMonth(openingDate) === 1 ? monthOf(openingDate) : addMonths(monthOf(openingDate), 1);
