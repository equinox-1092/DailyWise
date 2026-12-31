import { addDays, diffDays, endOfMonth, type LocalDate, monthOf } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import { budgetWindow } from './budget-window';
import { type FinancialProfile, nextPayDateAfter, payDatesBetween } from './financial-profile';
import { pendingSavings } from './savings';

/** Días que cubre un cobro: desde que llega hasta la víspera del siguiente. */
export interface PayPeriod {
  start: LocalDate;
  end: LocalDate;
}

/** Cobros fijos que faltan este mes. Con ingreso variable, ninguno: un cobro estimado puede no llegar. */
export const payPeriodsLeft = (profile: FinancialProfile, today: LocalDate): PayPeriod[] => {
  const schedule = profile.incomeType === 'FIJO' ? profile.fixedIncome?.schedule : undefined;
  if (!schedule) return [];
  return payDatesBetween(schedule, addDays(today, 1), endOfMonth(monthOf(today))).map((start) => ({
    start,
    end: addDays(nextPayDateAfter(schedule, start), -1),
  }));
};

export interface AssignableInputs {
  /** Con todo lo registrado hasta ahora, incluido lo apartado. */
  balanceCents: Cents;
  /** Todo lo apartado: ahorro y metas. */
  savedCents: Cents;
  incomeThisMonthCents: Cents;
  setAsideThisMonthCents: Cents;
  /** Sueldo cuyo día ya pasó y aún no se registra. */
  salaryDueCents: Cents;
  /** Pagos fijos y deudas por pagar hasta el fin del periodo actual y, en orden, hasta el fin de cada cobro que falta. */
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
  parts: AssignableParts;
}

/**
 * Dinero que se puede repartir entre las categorías este mes, con la misma resta que el monto del día:
 * disponible − ahorro − pagos fijos y deudas − colchón. De un sueldo que falta cobrar solo cuentan sus días de este mes.
 */
export const assignableMoney = (profile: FinancialProfile, today: LocalDate, inputs: AssignableInputs): Assignable => {
  const monthEnd = endOfMonth(monthOf(today));
  const inMonth = (free: Cents, start: LocalDate, end: LocalDate): Cents => {
    const days = Math.max(1, diffDays(start, end) + 1);
    return Math.floor((Math.max(0, free) * Math.min(days, diffDays(start, monthEnd) + 1)) / days);
  };
  const savingsAt = (income: Cents) => pendingSavings(profile, income, inputs.setAsideThisMonthCents);
  const pay = profile.fixedIncome?.amountCents ?? 0;

  let income = inputs.incomeThisMonthCents + inputs.salaryDueCents;
  const pendingNow = inputs.pendingUntil[0] ?? 0;
  const parts: AssignableParts = {
    balanceCents: inputs.balanceCents,
    savedCents: inputs.savedCents,
    pendingSavingsCents: savingsAt(inputs.incomeThisMonthCents),
    pendingPaymentsCents: pendingNow,
    cushionCents: profile.cushionCents,
  };
  const availableCents = inputs.balanceCents - inputs.savedCents;
  const ownedCents = availableCents - parts.pendingSavingsCents - pendingNow - profile.cushionCents;
  let free = availableCents + inputs.salaryDueCents - savingsAt(income) - pendingNow - profile.cushionCents;
  let maxCents = Math.max(0, free);
  let thisMonthCents = inMonth(free, today, budgetWindow(profile, today).endDate);

  payPeriodsLeft(profile, today).forEach(({ start, end }, i) => {
    const pending = (inputs.pendingUntil[i + 1] ?? 0) - (inputs.pendingUntil[i] ?? 0);
    // Lo que falte ahora sale del próximo sueldo.
    free = Math.min(0, free) + pay - (savingsAt(income + pay) - savingsAt(income)) - pending;
    income += pay;
    const share = inMonth(free, start, end);
    maxCents += share;
    thisMonthCents += share;
  });
  return { maxCents, thisMonthCents, expectedCents: Math.max(0, maxCents - Math.max(0, ownedCents)), ownedCents, parts };
};
