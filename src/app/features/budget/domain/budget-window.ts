import { addDays, diffDays, endOfMonth, type LocalDate, maxDate, monthOf } from '@/app/shared/domain/calendar';
import { type FinancialProfile, nextPayDateAfter } from './financial-profile';

export type WindowReason = 'PROXIMO_COBRO' | 'COBRO_ESTIMADO' | 'FIN_DE_MES';

export interface BudgetWindow {
  /** Último día que cubre el dinero actual (inclusive). */
  endDate: LocalDate;
  /** Días de hoy a endDate, incluido hoy. Siempre ≥ 1. */
  days: number;
  reason: WindowReason;
  /** Los pagos fijos que vencen hasta esta fecha se reservan. */
  fixedPaymentsUntil: LocalDate;
}

const windowTo = (today: LocalDate, endDate: LocalDate): number =>
  Math.max(1, diffDays(today, endDate) + 1);

export const budgetWindow = (profile: FinancialProfile, today: LocalDate): BudgetWindow => {
  if (profile.incomeType === 'FIJO' && profile.fixedIncome) {
    const endDate = addDays(nextPayDateAfter(profile.fixedIncome.schedule, today), -1);
    return { endDate, days: windowTo(today, endDate), reason: 'PROXIMO_COBRO', fixedPaymentsUntil: endDate };
  }

  const monthEnd = endOfMonth(monthOf(today));
  const estimated = profile.variableIncome?.nextEstimatedDate ?? null;
  // Un cobro estimado no está garantizado: los fijos se reservan al menos hasta fin de mes.
  if (estimated && estimated > today) {
    const endDate = addDays(estimated, -1);
    return {
      endDate,
      days: windowTo(today, endDate),
      reason: 'COBRO_ESTIMADO',
      fixedPaymentsUntil: maxDate(endDate, monthEnd),
    };
  }
  return { endDate: monthEnd, days: windowTo(today, monthEnd), reason: 'FIN_DE_MES', fixedPaymentsUntil: monthEnd };
};
