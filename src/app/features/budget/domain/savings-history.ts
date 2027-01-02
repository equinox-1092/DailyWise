import { endOfMonth, type LocalDate, type MonthKey, startOfMonth } from '@/app/shared/domain/calendar';
import type { BasisPoints, Cents } from '@/app/shared/domain/money';

/** Una operación del ahorro. Positivo aparta; negativo retira. */
export interface SavingsEntry {
  id: number;
  /** Del mes al que cuenta: los primeros días, completar el mes anterior se anota en él. */
  date: LocalDate;
  amountCents: Cents;
  goalId: number | null;
  goalName: string | null;
  /** Se apartó solo. */
  auto: boolean;
  /** null: la cuenta principal. */
  accountId: number | null;
}

/** META: cumple la meta del mes. MIXTO: la completa y sobra algo. ADICIONAL: pasa de la meta, o va a una meta con nombre. */
export type SavingsKind = 'META' | 'MIXTO' | 'ADICIONAL' | 'RETIRO';

export interface SavingsOperation extends SavingsEntry {
  kind: SavingsKind;
}

/** Lo que dice el libro del ahorro de un mes. */
export interface PeriodFacts {
  month: MonthKey;
  /** Ingresos del mes que cuentan para ahorrar. */
  incomeCents: Cents;
  /** null: la meta era un monto fijo. */
  appliedBp: BasisPoints | null;
  targetCents: Cents;
  /** Hasta aquí, lo apartado es de la meta (la del mes y lo atrasado que se pagó). */
  plannedLimitCents: Cents;
}

export interface SavingsPeriod extends PeriodFacts {
  plannedCents: Cents;
  extraCents: Cents;
  withdrawnCents: Cents;
  netCents: Cents;
  /** Ahorro acumulado al terminar el mes, con lo que se tenía antes de usar la app. */
  totalCents: Cents;
  /** La más reciente primero. */
  operations: SavingsOperation[];
}

/** Cada mes, del más antiguo al más reciente, con sus operaciones. `entries` en orden de fecha. */
export const savingsPeriods = (months: readonly PeriodFacts[], entries: readonly SavingsEntry[]): SavingsPeriod[] => {
  let totalCents = months.length === 0 ? 0 : entries.reduce((sum, e) => (e.date < startOfMonth(months[0].month) ? sum + e.amountCents : sum), 0);
  return months.map((m) => {
    let plannedCents = 0;
    let extraCents = 0;
    let withdrawnCents = 0;
    const operations = entries
      .filter((e) => e.date >= startOfMonth(m.month) && e.date <= endOfMonth(m.month))
      .map((e): SavingsOperation => {
        if (e.amountCents < 0) {
          withdrawnCents -= e.amountCents;
          return { ...e, kind: 'RETIRO' };
        }
        const planned = e.goalId === null ? Math.min(e.amountCents, Math.max(0, m.plannedLimitCents - plannedCents)) : 0;
        plannedCents += planned;
        extraCents += e.amountCents - planned;
        return { ...e, kind: planned === 0 ? 'ADICIONAL' : planned < e.amountCents ? 'MIXTO' : 'META' };
      })
      .reverse();
    const netCents = plannedCents + extraCents - withdrawnCents;
    totalCents += netCents;
    return { ...m, plannedCents, extraCents, withdrawnCents, netCents, totalCents, operations };
  });
};
