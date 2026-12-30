import { type FinancialProfile, monthlyEquivalent } from './financial-profile';
import { basisPointsOf, type BasisPoints, type Cents, percentOf } from '@/app/shared/domain/money';

/** Meta de ahorro del mes en S/. Variable: % de lo recibido en el mes. */
export const monthlySavingsTarget = (profile: FinancialProfile, incomeThisMonth: Cents): Cents => {
  const { mode, value } = profile.savings;
  if (profile.incomeType === 'VARIABLE' || !profile.fixedIncome) return percentOf(incomeThisMonth, value);
  if (mode === 'MONTO') return value;
  return percentOf(monthlyEquivalent(profile.fixedIncome), value);
};

/**
 * Cuánto ahorro corresponde haber apartado según lo cobrado en el mes.
 * Ingreso fijo: proporcional a lo cobrado, para no reservar toda la meta antes del sueldo.
 */
export const savingsDueSoFar = (profile: FinancialProfile, incomeThisMonth: Cents): Cents => {
  const target = monthlySavingsTarget(profile, incomeThisMonth);
  if (profile.incomeType === 'VARIABLE' || !profile.fixedIncome) return target;
  const expected = monthlyEquivalent(profile.fixedIncome);
  if (expected <= 0) return 0;
  return Math.min(target, Math.floor((target * incomeThisMonth) / expected));
};

export const pendingSavings = (
  profile: FinancialProfile,
  incomeThisMonth: Cents,
  setAsideThisMonth: Cents,
  // Retirar ahorros de antes deja el mes en negativo: eso no aumenta lo que toca apartar.
): Cents => Math.max(0, savingsDueSoFar(profile, incomeThisMonth) - Math.max(0, setAsideThisMonth));

/** Meta mostrada en % y en S/ a la vez (sincronizadas). */
export interface SyncedSavings {
  percent: BasisPoints;
  amountCents: Cents;
}

export const syncSavings = (
  edited: { percent: BasisPoints } | { amountCents: Cents },
  monthlyIncome: Cents,
): SyncedSavings =>
  'percent' in edited
    ? { percent: edited.percent, amountCents: percentOf(monthlyIncome, edited.percent) }
    : { percent: basisPointsOf(edited.amountCents, monthlyIncome), amountCents: edited.amountCents };
