import { addDays, endOfMonth, type LocalDate, monthOf } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import { budgetWindow } from './budget-window';
import { type FinancialProfile, nextPayDateAfter, payDatesBetween } from './financial-profile';
import { NO_SALARY, type SalaryStatus } from './salary';
import { expectedIncome, type MonthFacts, reservable, savingsBase, settleMonth } from './savings';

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

/** Cada monto de la resta, para mostrarla línea por línea. */
export interface AssignableParts {
  /** Saldo actual: ya sin lo gastado. */
  balanceCents: Cents;
  /** Ahorro reservado = lo apartado + lo que falta apartar. */
  savedCents: Cents;
  pendingSavingsCents: Cents;
  /** Pagos reservados: pagos fijos, tarjetas y deudas. */
  pendingPaymentsCents: Cents;
  cushionCents: Cents;
}

export interface Assignable {
  /** Dinero disponible para el presupuesto. Negativo si lo reservado pasa del saldo. */
  availableCents: Cents;
  /** Lo mismo, sin bajar de 0: lo más que puede quedar por gastar entre todos los límites. */
  maxCents: Cents;
  /** Hay un sueldo por registrar: hasta entonces no se cuenta. */
  salaryDue: boolean;
  parts: AssignableParts;
}

/**
 * Dinero disponible para el presupuesto: saldo − ahorro − pagos − colchón, la misma resta que el monto del día. Solo cuenta
 * lo que ya se tiene: un sueldo que falta cobrar se reparte cuando llega.
 */
export const assignableMoney = (profile: FinancialProfile, today: LocalDate, { balanceCents, savedCents, month, salary, pendingUntil }: AssignableInputs): Assignable => {
  const pendingPaymentsCents = pendingUntil[0] ?? 0;
  const beforeSavings = balanceCents - savedCents - pendingPaymentsCents - profile.cushionCents;
  const pendingSavingsCents = reservable(settleMonth(profile, monthOf(today), month).pendingCents, beforeSavings);
  const availableCents = beforeSavings - pendingSavingsCents;
  return {
    availableCents,
    maxCents: Math.max(0, availableCents),
    salaryDue: salary.dueOn !== null,
    parts: { balanceCents, savedCents, pendingSavingsCents, pendingPaymentsCents, cushionCents: profile.cushionCents },
  };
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
  let [low, high] = [0, savingsBase(profile, incomeCents, month)];
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
};
