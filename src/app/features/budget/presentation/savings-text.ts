import { type FinancialProfile, monthlyEquivalent } from '@/app/features/budget/domain/financial-profile';
import { syncSavings } from '@/app/features/budget/domain/savings';
import { t } from '@/app/shared/i18n';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';

/** Meta de ahorro del perfil en pocas palabras: el monto del mes o, con ingreso variable, el porcentaje. */
export const savingsText = (p: FinancialProfile): { value: string; detail: string } => {
  if (!p.fixedIncome) return { value: formatPercent(p.savings.value), detail: t('De cada ingreso') };
  const { percent, amountCents } = syncSavings(
    p.savings.mode === 'PORCENTAJE' ? { percent: p.savings.value } : { amountCents: p.savings.value },
    monthlyEquivalent(p.fixedIncome),
  );
  return { value: formatMoney(amountCents), detail: t('{percent} de tu ingreso', { percent: formatPercent(percent) }) };
};
