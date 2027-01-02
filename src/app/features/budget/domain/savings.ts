import { addMonths, endOfMonth, type MonthKey, monthOf, startOfMonth } from '@/app/shared/domain/calendar';
import { type FinancialProfile, monthlyEquivalent, payDatesBetween, type SavingsGoal, type SavingsRule } from './financial-profile';
import { basisPointsOf, type BasisPoints, type Cents, percentOf } from '@/app/shared/domain/money';

/**
 * Lo que trae el sueldo fijo en `month`. Por semana hay meses de 4 y de 5 cobros: con el promedio, en uno de 4 la meta
 * sería más de lo que la app pide apartar, y no se podría cumplir.
 */
export const expectedIncome = (profile: FinancialProfile, month?: MonthKey): Cents => {
  const { fixedIncome } = profile;
  if (!fixedIncome) return 0;
  if (!month || fixedIncome.schedule.frequency !== 'SEMANAL') return monthlyEquivalent(fixedIncome);
  return payDatesBetween(fixedIncome.schedule, startOfMonth(month), endOfMonth(month)).length * fixedIncome.amountCents;
};

/** La meta que regía en `month`. */
export const savingsRuleIn = (profile: FinancialProfile, month: MonthKey): SavingsGoal => profile.savingsLog?.findLast((r) => r.from <= month) ?? profile.savings;

/** Anota la meta nueva desde `month`; los meses anteriores conservan la suya. */
export const logSavings = (current: FinancialProfile, next: SavingsGoal, month: MonthKey): SavingsRule[] | undefined => {
  const { mode, value } = current.savings;
  if (mode === next.mode && value === next.value) return current.savingsLog;
  const before = current.savingsLog ?? [{ from: monthOf(current.openingDate), mode, value }];
  return [...before.filter((r) => r.from < month), { from: month, mode: next.mode, value: next.value }];
};

/** Desde este mes se ahorra de cada ingreso. Antes, solo hasta la meta del sueldo: aplicarlo a meses ya cerrados haría aparecer ahorro atrasado. */
const EVERY_INCOME_FROM: MonthKey = '2027-01';
const everyIncome = (profile: FinancialProfile, month?: MonthKey): boolean => profile.savings.mode === 'PORCENTAJE' && month !== undefined && month >= EVERY_INCOME_FROM;

/** El ingreso del mes sobre el que se calcula la meta: el que se espera o, si entró más, todo lo que entró. */
export const savingsBase = (profile: FinancialProfile, incomeThisMonth: Cents, month?: MonthKey): Cents => {
  if (profile.incomeType === 'VARIABLE' || !profile.fixedIncome) return incomeThisMonth;
  const expected = expectedIncome(profile, month);
  return everyIncome(profile, month) ? Math.max(expected, incomeThisMonth) : expected;
};

/** Meta de ahorro del mes en S/. En %: de lo recibido en el mes y, con sueldo fijo, al menos de lo que se espera cobrar. */
export const monthlySavingsTarget = (profile: FinancialProfile, incomeThisMonth: Cents, month?: MonthKey): Cents => {
  const { mode, value } = profile.savings;
  if (mode === 'MONTO' && profile.incomeType === 'FIJO' && profile.fixedIncome) return value;
  return percentOf(savingsBase(profile, incomeThisMonth, month), value);
};

/**
 * Cuánto ahorro corresponde haber apartado según lo cobrado en el mes. En %: el porcentaje de cada ingreso, sea el sueldo u otro.
 * Con un monto fijo: proporcional a lo cobrado, para no reservar toda la meta antes del sueldo, y nunca más que ese monto.
 */
export const savingsDueSoFar = (profile: FinancialProfile, incomeThisMonth: Cents, month?: MonthKey): Cents => {
  const target = monthlySavingsTarget(profile, incomeThisMonth, month);
  if (profile.incomeType === 'VARIABLE' || !profile.fixedIncome) return target;
  if (everyIncome(profile, month)) return percentOf(incomeThisMonth, profile.savings.value);
  const expected = expectedIncome(profile, month);
  if (expected <= 0) return 0;
  return Math.min(target, Math.floor((target * incomeThisMonth) / expected));
};

/** Lo que entró y salió del ahorro general en un mes, y lo que ya había. */
export interface MonthSavings {
  inCents: Cents;
  outCents: Cents;
  previousCents: Cents;
}

/** Lo apartado este mes. Un retiro usa primero el ahorro de meses anteriores: apartar siempre baja lo que falta. */
export const setAsideIn = ({ inCents, outCents, previousCents }: MonthSavings): Cents =>
  Math.max(0, inCents - Math.max(0, outCents - Math.max(0, previousCents)));

/** Con qué empieza un mes. */
export interface MonthStart {
  /** Ahorro de meses anteriores que no se apartó. */
  carriedCents: Cents;
  /** Lo ya apartado el mes pasado para este: su sueldo llegó antes. */
  advanceCents: Cents;
  /** Lo que este mes no se pide: el usuario decidió no apartarlo, o ya lo apartó al completar el mes anterior. */
  waivedCents: Cents;
  /** Lo ahorrado antes que el usuario decidió contar: baja primero lo atrasado y después la meta de este mes. No pasa al siguiente. */
  countedCents: Cents;
}

export interface MonthFacts extends MonthStart {
  /** Lo cobrado de este mes, por su día de cobro. */
  incomeCents: Cents;
  /** Sueldos del mes anterior que llegaron este mes. No entran en el límite de una meta al mes. */
  lateIncomeCents: Cents;
  /** Lo que ya llegó del mes siguiente. */
  nextIncomeCents: Cents;
  /** Sueldos de este mes que llegaron en los primeros días del siguiente, cuando este todavía se puede completar. */
  graceIncomeCents: Cents;
  setAsideCents: Cents;
}

export interface SettledMonth {
  /** Falta apartar de meses anteriores. */
  arrearsCents: Cents;
  /** Todo lo que falta apartar. */
  pendingCents: Cents;
  /** Lo apartado para la meta de este mes. */
  doneCents: Cents;
  /** Lo apartado que no es de este mes: pagó lo atrasado o adelantó el siguiente, menos lo que ya venía adelantado. */
  elsewhereCents: Cents;
  /** Lo ahorrado antes que cuenta para la meta de este mes, ya sin lo que bajó lo atrasado. */
  countedOwnCents: Cents;
  /** Con qué empieza el mes siguiente. */
  carry: MonthStart;
}

/** Reparte lo apartado en el mes: primero lo atrasado, después la meta del mes y al final lo que ya llegó del siguiente. */
export const settleMonth = (profile: FinancialProfile, month: MonthKey, f: MonthFacts): SettledMonth => {
  const regular = savingsDueSoFar(profile, f.incomeCents, month);
  const due = Math.max(0, regular + savingsDueSoFar(profile, f.lateIncomeCents, month) - f.advanceCents);
  const nextDue = savingsDueSoFar(profile, f.nextIncomeCents, addMonths(month, 1));
  const arrears = Math.max(0, f.carriedCents - Math.max(0, f.waivedCents - due));
  const countedOld = Math.min(f.countedCents, arrears);
  const old = arrears - countedOld;
  const countedOwnCents = f.countedCents - countedOld;
  const asked = Math.max(0, due - f.waivedCents);
  const own = Math.max(0, asked - countedOwnCents);
  const paidOld = Math.min(f.setAsideCents, old);
  const paidOwn = Math.min(f.setAsideCents - paidOld, own);
  const ahead = Math.min(f.setAsideCents - paidOld - paidOwn, nextDue);
  // Al completar este mes con un sueldo que llegó tarde, el siguiente ya no pide el ahorro de ese sueldo.
  const missing = Math.max(0, monthlySavingsTarget(profile, f.incomeCents, month) - regular);
  const covered = Math.min(f.setAsideCents - paidOld - paidOwn - ahead, missing, savingsDueSoFar(profile, f.graceIncomeCents, month));
  // Lo contado que no hizo falta porque el sueldo no llegó: baja lo que se pedirá cuando llegue.
  const countedLater = Math.min(countedOwnCents - (asked - own), Math.max(0, savingsDueSoFar(profile, f.graceIncomeCents, month) - covered));
  const elsewhereCents = paidOld + ahead - f.advanceCents;
  return {
    arrearsCents: old - paidOld,
    pendingCents: old - paidOld + own - paidOwn + nextDue - ahead,
    doneCents: f.setAsideCents - elsewhereCents,
    elsewhereCents,
    countedOwnCents,
    carry: { carriedCents: old - paidOld + own - paidOwn, advanceCents: ahead, waivedCents: covered + countedLater, countedCents: 0 },
  };
};

/** Lo que se reserva de verdad: nunca más de lo que queda libre. Pedir apartar más crearía el faltante que se quiere evitar. */
export const reservable = (pendingCents: Cents, freeCents: Cents): Cents => Math.min(pendingCents, Math.max(0, freeCents));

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
