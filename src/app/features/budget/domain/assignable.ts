import { addDays, diffDays, endOfMonth, type LocalDate, monthOf } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import { budgetWindow } from './budget-window';
import { type FinancialProfile, nextPayDateAfter, payDatesBetween } from './financial-profile';
import { NO_SALARY, type SalaryStatus } from './salary';
import { expectedIncome, type MonthFacts, reservable, settleMonth } from './savings';

/** Días que cubre un cobro: desde que llega hasta la víspera del siguiente. */
export interface PayPeriod {
  start: LocalDate;
  end: LocalDate;
}

/** Cobros fijos que faltan este mes. Con ingreso variable, ninguno: un cobro estimado puede no llegar. */
export const payPeriodsLeft = (profile: FinancialProfile, today: LocalDate, salary: SalaryStatus = NO_SALARY): PayPeriod[] => {
  const schedule = profile.incomeType === 'FIJO' ? profile.fixedIncome?.schedule : undefined;
  // Con un sueldo vencido sin registrar no se cuenta con los siguientes: puede que tampoco lleguen.
  if (!schedule || salary.dueOn) return [];
  // Un sueldo adelantado ya está en el saldo: contarlo otra vez repartiría dinero que no existe.
  const from = salary.nextPaid ? nextPayDateAfter(schedule, today) : today;
  return payDatesBetween(schedule, addDays(from, 1), endOfMonth(monthOf(today))).map((start) => ({
    start,
    end: addDays(nextPayDateAfter(schedule, start), -1),
  }));
};

/** Los periodos que tocan este mes: el actual y uno por cada cobro que falta. `date`: cuándo empieza; `until`: qué pagos cubre. */
export const assignablePeriods = (profile: FinancialProfile, today: LocalDate, salary: SalaryStatus): { date: LocalDate; until: LocalDate; salary: SalaryStatus }[] => {
  // Aunque falte registrar el sueldo, lo que vence en todo el periodo ya tiene dueño.
  const now: SalaryStatus = { ...salary, dueOn: null };
  return [{ date: today, until: budgetWindow(profile, today, now).fixedPaymentsUntil, salary: now }, ...payPeriodsLeft(profile, today, salary).map(({ start, end }) => ({ date: start, until: end, salary: NO_SALARY }))];
};

export interface AssignableInputs {
  /** Con todo lo registrado hasta ahora, incluido lo apartado. */
  balanceCents: Cents;
  /** Todo lo apartado: ahorro y metas. */
  savedCents: Cents;
  /** El ahorro del mes hasta ahora. */
  month: MonthFacts;
  /** Cómo va el sueldo. Uno vencido sin registrar no se reparte: no se sabe si llegó. */
  salary: SalaryStatus;
  /** Lo que hay que tener guardado en cada uno de `assignablePeriods`. */
  pendingUntil: readonly Cents[];
}

/** La resta, línea por línea, para mostrarla: sin `expectedCents`, su resultado es lo que ya se tiene libre. */
export interface AssignableParts {
  balanceCents: Cents;
  savedCents: Cents;
  pendingSavingsCents: Cents;
  pendingPaymentsCents: Cents;
  cushionCents: Cents;
}

export interface Assignable {
  /** Lo más que pueden sumar los límites: pasar de aquí es repartir dinero que no existe. */
  maxCents: Cents;
  /** Lo que se puede gastar de aquí a fin de mes sin tocar los días del mes siguiente. */
  thisMonthCents: Cents;
  /** Parte de `maxCents` que todavía no se cobra. */
  expectedCents: Cents;
  /** Lo libre con lo que ya se tiene. Negativo si falta. */
  ownedCents: Cents;
  /** Hay un sueldo por registrar: hasta entonces no se cuenta. */
  salaryDue: boolean;
  parts: AssignableParts;
}

/**
 * Dinero que se puede repartir entre las categorías este mes, con la misma resta que el monto del día:
 * disponible − ahorro − pagos fijos y deudas − colchón. De un sueldo que falta cobrar solo cuentan sus días de este mes.
 */
export const assignableMoney = (profile: FinancialProfile, today: LocalDate, inputs: AssignableInputs): Assignable => {
  const { salary } = inputs;
  const monthEnd = endOfMonth(monthOf(today));
  const inMonth = (free: Cents, start: LocalDate, end: LocalDate): Cents => {
    const days = Math.max(1, diffDays(start, end) + 1);
    return Math.floor((Math.max(0, free) * Math.min(days, diffDays(start, monthEnd) + 1)) / days);
  };
  const savingsAt = (incomeCents: Cents) => settleMonth(profile, monthOf(today), { ...inputs.month, incomeCents }).pendingCents;
  const pay = profile.fixedIncome?.amountCents ?? 0;

  let income = inputs.month.incomeCents;
  const pendingNow = inputs.pendingUntil[0] ?? 0;
  const availableCents = inputs.balanceCents - inputs.savedCents;
  const beforeSavings = availableCents - pendingNow - profile.cushionCents;
  const parts: AssignableParts = {
    balanceCents: inputs.balanceCents,
    savedCents: inputs.savedCents,
    pendingSavingsCents: reservable(savingsAt(income), beforeSavings),
    pendingPaymentsCents: pendingNow,
    cushionCents: profile.cushionCents,
  };
  const ownedCents = beforeSavings - parts.pendingSavingsCents;
  // El ahorro que ahora no se puede apartar saldrá del próximo sueldo.
  let free = beforeSavings - savingsAt(income);
  let maxCents = Math.max(0, ownedCents);
  let thisMonthCents = inMonth(ownedCents, today, budgetWindow(profile, today, { ...salary, dueOn: null }).endDate);

  payPeriodsLeft(profile, today, salary).forEach(({ start, end }, i) => {
    const pending = (inputs.pendingUntil[i + 1] ?? 0) - (inputs.pendingUntil[i] ?? 0);
    // Lo que falte ahora sale del próximo sueldo.
    free = Math.min(0, free) + pay - (savingsAt(income + pay) - savingsAt(income)) - pending;
    income += pay;
    const share = inMonth(free, start, end);
    maxCents += share;
    thisMonthCents += share;
  });
  return { maxCents, thisMonthCents, expectedCents: Math.max(0, maxCents - Math.max(0, ownedCents)), ownedCents, salaryDue: salary.dueOn !== null, parts };
};

/**
 * Lo más que puede ser la meta con lo que queda del dinero de este mes: lo ya gastado no se puede ahorrar. Solo cuenta los
 * cobros que faltan para completar el ingreso del mes. null si ese dinero aún no llega (o el ingreso es variable): manda el ingreso.
 */
export const maxGoalCents = (profile: FinancialProfile, today: LocalDate, inputs: AssignableInputs): Cents | null => {
  const pay = profile.incomeType === 'FIJO' ? (profile.fixedIncome?.amountCents ?? 0) : 0;
  const { incomeCents } = inputs.month;
  if (pay <= 0 || incomeCents <= 0) return null;
  const month = monthOf(today);
  const expected = expectedIncome(profile, month);
  // Uno ya llegó, aunque al configurar quedara solo una parte: con un cobro al mes no se cuenta con el siguiente.
  const pays = Math.max(0, Math.min(payPeriodsLeft(profile, today, inputs.salary).length, Math.round((expected - incomeCents) / pay), Math.round(expected / pay) - 1));
  const money = inputs.balanceCents - inputs.savedCents - profile.cushionCents - (inputs.pendingUntil[pays] ?? 0) + pays * pay;
  const fits = (value: Cents) => settleMonth({ ...profile, savings: { mode: 'MONTO', value } }, month, { ...inputs.month, incomeCents: Math.max(expected, incomeCents + pays * pay) }).pendingCents <= money;
  let [low, high] = [0, expected];
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
};
