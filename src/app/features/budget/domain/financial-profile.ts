import { addDays, addMonths, dateInMonth, diffDays, type LocalDate, type MonthKey, monthOf } from '@/app/shared/domain/calendar';
import type { BasisPoints, Cents } from '@/app/shared/domain/money';

export type IncomeType = 'FIJO' | 'VARIABLE';
export type ExpenseStyle = 'FIJOS' | 'FLUCTUANTES';
export type PayFrequency = 'SEMANAL' | 'QUINCENAL' | 'MENSUAL';
export type SavingsMode = 'PORCENTAJE' | 'MONTO';

/** 31 en `payDays` significa "fin de mes". */
export interface PaySchedule {
  frequency: PayFrequency;
  /** MENSUAL: 1 día; QUINCENAL: 2 días. Ignorado en SEMANAL. */
  payDays: number[];
  /** Una fecha de cobro conocida. Define el día de la semana en SEMANAL. */
  anchorDate: LocalDate;
}

export interface FixedIncome {
  amountCents: Cents;
  schedule: PaySchedule;
}

export interface VariableIncome {
  /** No cuenta como dinero disponible; solo define los días a cubrir. */
  nextEstimatedDate: LocalDate | null;
  referenceMonthlyCents: Cents | null;
}

export interface SavingsGoal {
  /** Con ingreso variable siempre es PORCENTAJE (un % de cada ingreso). */
  mode: SavingsMode;
  /** Puntos básicos si es PORCENTAJE; céntimos si es MONTO. */
  value: number;
}

export interface FinancialProfile {
  incomeType: IncomeType;
  expenseStyle: ExpenseStyle;
  fixedIncome: FixedIncome | null;
  variableIncome: VariableIncome | null;
  savings: SavingsGoal;
  cushionCents: Cents;
  openingBalanceCents: Cents;
  /** Los movimientos anteriores a esta fecha ya están incluidos en el saldo inicial. */
  openingDate: LocalDate;
  /** Parte del saldo inicial que es el último sueldo; 0 si dijo que no está ahí. Sin dato, no respondió. */
  openingIncomeCents?: Cents;
}

/** Lo cobrado que vino dentro del saldo inicial. No es un movimiento: solo cuenta para el ahorro del mes en que empezó. */
export const openingIncomeIn = (profile: FinancialProfile, month: MonthKey): Cents =>
  monthOf(profile.openingDate) === month ? (profile.openingIncomeCents ?? 0) : 0;

const sortedPayDays = (schedule: PaySchedule): number[] =>
  [...schedule.payDays].sort((a, b) => a - b);

/** Primer día de cobro estrictamente posterior a `today`: el día de cobro inicia el periodo nuevo. */
export const nextPayDateAfter = (schedule: PaySchedule, today: LocalDate): LocalDate => {
  if (schedule.frequency === 'SEMANAL') {
    const diff = diffDays(schedule.anchorDate, today);
    if (diff < 0) return schedule.anchorDate;
    return addDays(schedule.anchorDate, (Math.floor(diff / 7) + 1) * 7);
  }
  const days = sortedPayDays(schedule);
  for (let offset = 0; offset <= 2; offset += 1) {
    const month = addMonths(monthOf(today), offset);
    const candidate = days.map((d) => dateInMonth(month, d)).find((date) => date > today);
    if (candidate) return candidate;
  }
  return addDays(today, 1);
};

/** Fechas de cobro dentro de [from, to], para recordatorios. */
export const payDatesBetween = (schedule: PaySchedule, from: LocalDate, to: LocalDate): LocalDate[] => {
  const dates: LocalDate[] = [];
  let cursor = nextPayDateAfter(schedule, addDays(from, -1));
  while (cursor <= to && dates.length < 100) {
    dates.push(cursor);
    cursor = nextPayDateAfter(schedule, cursor);
  }
  return dates;
};

/** Ingreso fijo expresado como monto mensual. */
export const monthlyEquivalent = (income: FixedIncome): Cents => {
  if (income.schedule.frequency === 'MENSUAL') return income.amountCents;
  if (income.schedule.frequency === 'QUINCENAL') return income.amountCents * 2;
  return Math.floor((income.amountCents * 52) / 12);
};

export const savingsPercent = (profile: FinancialProfile): BasisPoints | null =>
  profile.savings.mode === 'PORCENTAJE' ? profile.savings.value : null;
