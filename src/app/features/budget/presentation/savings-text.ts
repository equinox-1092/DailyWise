import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { expectedIncome, syncSavings } from '@/app/features/budget/domain/savings';
import type { MonthKey } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';

/** Meta de ahorro del perfil en pocas palabras: el monto del mes o, con ingreso variable, el porcentaje. */
export const savingsText = (p: FinancialProfile, month: MonthKey): { value: string; detail: string } => {
  if (!p.fixedIncome) return { value: formatPercent(p.savings.value), detail: t('De cada ingreso') };
  const { percent, amountCents } = syncSavings(
    p.savings.mode === 'PORCENTAJE' ? { percent: p.savings.value } : { amountCents: p.savings.value },
    expectedIncome(p, month),
  );
  return { value: formatMoney(amountCents), detail: t('{percent} de tu ingreso', { percent: formatPercent(percent) }) };
};
