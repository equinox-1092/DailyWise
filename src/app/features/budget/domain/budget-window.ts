import { addDays, diffDays, type LocalDate, maxDate } from '@/app/shared/domain/calendar';
import { type FinancialProfile, nextPayDateAfter } from './financial-profile';
import { NO_SALARY, type SalaryStatus } from './salary';

/** `FIN_DE_MES` solo está en días guardados por versiones anteriores a la 1.17. */
export type WindowReason = 'PROXIMO_COBRO' | 'COBRO_ESTIMADO' | 'TREINTA_DIAS' | 'FIN_DE_MES';

export interface BudgetWindow {
  /** Último día que cubre el dinero actual (inclusive). */
  endDate: LocalDate;
  /** Días de hoy a endDate, incluido hoy. Siempre ≥ 1. */
  days: number;
  reason: WindowReason;
  /** Los pagos fijos que vencen hasta esta fecha se reservan completos. */
  fixedPaymentsUntil: LocalDate;
}

/** Sin saber cuándo se cobra, el dinero se reparte siempre en los próximos 30 días. */
export const ROLLING_DAYS = 30;
/** Un cobro estimado puede no llegar: la víspera no se ofrece todo. */
export const MIN_ESTIMATED_DAYS = 7;

const windowTo = (today: LocalDate, endDate: LocalDate): number =>
  Math.max(1, diffDays(today, endDate) + 1);

export const budgetWindow = (profile: FinancialProfile, today: LocalDate, salary: SalaryStatus = NO_SALARY): BudgetWindow => {
  if (profile.incomeType === 'FIJO' && profile.fixedIncome) {
    const { schedule } = profile.fixedIncome;
    const next = nextPayDateAfter(schedule, today);
    // Con el sueldo adelantado en la mano, el periodo nuevo ya empezó.
    const endDate = addDays(salary.nextPaid ? nextPayDateAfter(schedule, next) : next, -1);
    return {
      endDate,
      days: windowTo(today, endDate),
      reason: 'PROXIMO_COBRO',
      // El día de cobro, antes de registrar el sueldo, no se anuncia como faltante lo que ese sueldo va a pagar.
      fixedPaymentsUntil: salary.dueOn === today ? today : endDate,
    };
  }

  const rolling = addDays(today, ROLLING_DAYS - 1);
  const estimated = profile.variableIncome?.nextEstimatedDate ?? null;
  // Un cobro estimado no está garantizado: los fijos de los próximos 30 días se reservan igual.
  if (estimated && estimated > today) {
    const endDate = maxDate(addDays(estimated, -1), addDays(today, MIN_ESTIMATED_DAYS - 1));
    return { endDate, days: windowTo(today, endDate), reason: 'COBRO_ESTIMADO', fixedPaymentsUntil: maxDate(endDate, rolling) };
  }
  return { endDate: rolling, days: ROLLING_DAYS, reason: 'TREINTA_DIAS', fixedPaymentsUntil: rolling };
};
