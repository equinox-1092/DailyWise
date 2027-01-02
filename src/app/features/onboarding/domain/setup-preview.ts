import { addMonths, dateInMonth, type LocalDate, monthOf } from '@/app/shared/domain/calendar';
import { type Assignable, assignableMoney, assignablePeriods } from '@/app/features/budget/domain/assignable';
import { budgetWindow } from '@/app/features/budget/domain/budget-window';
import { computeDailyBudget, type DailyBudget } from '@/app/features/budget/domain/daily-budget';
import { type DatedDue, duesHorizon, monthBefore, openingIncomeIn, reservedCents, type SalaryStatus, salaryStatus } from '@/app/features/budget/domain/salary';
import { type MonthFacts, monthlySavingsTarget, reservable, settleMonth } from '@/app/features/budget/domain/savings';
import { suggestCategoryBudgets } from '@/app/features/categories/domain/category';
import { dueDatesBetween } from '@/app/features/fixed-payments/domain/fixed-payment';
import { type FinancialProfile, monthlyEquivalent, type PaySchedule } from '@/app/features/budget/domain/financial-profile';
import { type Cents, percentOf } from '@/app/shared/domain/money';
import { cashToday, type DraftFixedPayment, type SetupDraft } from './setup-draft';

const DEFAULT_SAVINGS_BP = 1_000;
const DEFAULT_CUSHION_CENTS = 5_000;
const FIXED_CUSHION_BP = 500;
const VARIABLE_CUSHION_BP = 1_000;

const scheduleFrom = (draft: SetupDraft): PaySchedule => {
  const f = draft.fixedIncome ?? {};
  return {
    frequency: f.frequency ?? 'MENSUAL',
    payDays: f.payDays ?? [],
    anchorDate: f.nextPayDate ?? '1970-01-01',
  };
};

/** Lo que queda de su último sueldo: nunca más de lo que tiene fuera de su ahorro. Así no se le pide apartar lo que ya gastó. */
const lastSalaryLeft = (draft: SetupDraft): Cents =>
  draft.hasLastSalary ? Math.max(0, Math.min(draft.fixedIncome?.amountCents ?? 0, (cashToday(draft) ?? 0) - (draft.alreadySavedCents ?? 0))) : 0;

/** Convierte las respuestas completas en el perfil financiero. */
export const draftToProfile = (draft: SetupDraft, today: LocalDate): FinancialProfile => {
  const isFixed = draft.incomeType !== 'VARIABLE';
  return {
    incomeType: isFixed ? 'FIJO' : 'VARIABLE',
    expenseStyle: draft.expenseStyle ?? 'FLUCTUANTES',
    fixedIncome: isFixed ? { amountCents: draft.fixedIncome?.amountCents ?? 0, schedule: scheduleFrom(draft) } : null,
    variableIncome: isFixed
      ? null
      : {
          nextEstimatedDate: draft.variableIncome?.nextEstimatedDate ?? null,
          referenceMonthlyCents: draft.variableIncome?.referenceMonthlyCents ?? null,
        },
    savings: isFixed
      ? (draft.savings ?? { mode: 'PORCENTAJE', value: 0 })
      : { mode: 'PORCENTAJE', value: draft.variableIncome?.savingsPercent ?? 0 },
    cushionCents: draft.cushionCents ?? 0,
    openingBalanceCents: cashToday(draft) ?? 0,
    openingDate: today,
    ...(isFixed && draft.hasLastSalary !== undefined && { openingIncomeCents: lastSalaryLeft(draft) }),
    ...(isFixed && draft.hasLastSalary && draft.salaryIsNext !== undefined && { openingIsNextPay: draft.salaryIsNext }),
  };
};

/** Ingreso mensual de referencia para sugerencias (no se usa como dinero disponible). */
export const referenceMonthlyIncome = (draft: SetupDraft, today: LocalDate): Cents => {
  const profile = draftToProfile(draft, today);
  if (profile.fixedIncome) return monthlyEquivalent(profile.fixedIncome);
  return draft.variableIncome?.referenceMonthlyCents ?? draft.variableIncome?.availableCents ?? 0;
};

export const fixedPaymentsMonthlyTotal = (payments: readonly DraftFixedPayment[]): Cents =>
  payments.reduce((sum, p) => sum + p.amountCents, 0);

export interface SetupSuggestions {
  cushionCents: Cents;
  cushionExplanation: 'PORCENTAJE_SUELDO' | 'PORCENTAJE_PROMEDIO' | 'MONTO_BASE';
  /** Ingreso − pagos fijos − meta de ahorro, por mes. */
  freeMonthlyCents: Cents;
  /** Lo que se puede repartir entre las categorías este mes. */
  assignable: Assignable;
  /** Lo que se repartió en `categoryBudgets`: el dinero de un mes normal, o menos si ahora no lo tiene. */
  spreadCents: Cents;
  categoryBudgets: Record<string, Cents>;
}

/** Al configurar solo se sabe del sueldo que vino en el saldo. */
const openingSalary = (profile: FinancialProfile, today: LocalDate): SalaryStatus => salaryStatus(profile, today, []);

/** Al configurar no hay ingresos registrados: solo se aparta del sueldo que ya está en el saldo, aunque sea el del mes que viene. */
const openingMonth = (profile: FinancialProfile, today: LocalDate): MonthFacts => ({
  carriedCents: 0,
  advanceCents: 0,
  waivedCents: 0,
  countedCents: 0,
  incomeCents: openingIncomeIn(profile, monthOf(today)),
  lateIncomeCents: 0,
  graceIncomeCents: 0,
  nextIncomeCents: openingIncomeIn(profile, addMonths(monthOf(today), 1)),
  setAsideCents: 0,
});

const assignableFromDraft = (draft: SetupDraft, profile: FinancialProfile, today: LocalDate): Assignable =>
  assignableMoney(profile, today, {
    balanceCents: profile.openingBalanceCents,
    savedCents: draft.alreadySavedCents ?? 0,
    month: openingMonth(profile, today),
    salary: openingSalary(profile, today),
    pendingUntil: assignablePeriods(profile, today, openingSalary(profile, today)).map(({ date, until, salary }) =>
      reservedCents(profile, date, salary, until, duesFromDraft(draft.fixedPayments ?? [], today, duesHorizon(until))),
    ),
  });

export const setupSuggestions = (draft: SetupDraft, today: LocalDate): SetupSuggestions => {
  const income = referenceMonthlyIncome(draft, today);
  const profile = draftToProfile(draft, today);
  const savings = monthlySavingsTarget(profile, income);
  const freeMonthlyCents = income - fixedPaymentsMonthlyTotal(draft.fixedPayments ?? []) - savings;

  const isFixed = draft.incomeType !== 'VARIABLE';
  const hasReference = isFixed || (draft.variableIncome?.referenceMonthlyCents ?? 0) > 0;
  const cushionCents = hasReference
    ? percentOf(income, isFixed ? FIXED_CUSHION_BP : VARIABLE_CUSHION_BP)
    : DEFAULT_CUSHION_CENTS;

  const assignable = assignableFromDraft(draft, profile, today);
  const spreadCents = Math.max(0, Math.min(freeMonthlyCents, assignable.maxCents));
  return {
    cushionCents,
    cushionExplanation: !hasReference ? 'MONTO_BASE' : isFixed ? 'PORCENTAJE_SUELDO' : 'PORCENTAJE_PROMEDIO',
    freeMonthlyCents,
    assignable,
    spreadCents,
    categoryBudgets: suggestCategoryBudgets(spreadCents),
  };
};

/** Completa con lo sugerido lo que no se preguntó: ahorro, imprevistos y cómo son los gastos. Todo se puede cambiar antes de empezar. */
export const withSuggestions = (draft: SetupDraft, today: LocalDate): SetupDraft => {
  const filled: SetupDraft =
    draft.incomeType === 'VARIABLE'
      ? { ...draft, variableIncome: { savingsPercent: DEFAULT_SAVINGS_BP, ...draft.variableIncome } }
      : { ...draft, savings: draft.savings ?? { mode: 'PORCENTAJE', value: DEFAULT_SAVINGS_BP } };
  const fixed = fixedPaymentsMonthlyTotal(draft.fixedPayments ?? []);
  return {
    ...filled,
    fixedPayments: draft.fixedPayments ?? [],
    // Más de la mitad del ingreso se va en lo que se repite cada mes.
    expenseStyle: draft.expenseStyle ?? (fixed > 0 && fixed * 2 > referenceMonthlyIncome(filled, today) ? 'FIJOS' : 'FLUCTUANTES'),
    cushionCents: draft.cushionCents ?? setupSuggestions(filled, today).cushionCents,
  };
};

const duesFromDraft = (payments: readonly DraftFixedPayment[], today: LocalDate, until: LocalDate): DatedDue[] => {
  const month = monthOf(today);
  return payments.flatMap((p) =>
    dueDatesBetween({ dueDay: p.dueDay, startMonth: month }, month, monthOf(until))
      .filter((date) => date <= until && !(p.paidThisPeriod && date === dateInMonth(month, p.dueDay)))
      .map((dueDate) => ({ dueDate, amountCents: p.amountCents, since: monthBefore(dueDate) })),
  );
};

/** Pagos fijos pendientes desde hoy hasta `until`, según las respuestas (incluye vencidos de este mes). */
export const pendingFixedFromDraft = (payments: readonly DraftFixedPayment[], today: LocalDate, until: LocalDate): Cents =>
  duesFromDraft(payments, today, until).reduce((sum, due) => sum + due.amountCents, 0);

export interface SetupPreview {
  budget: DailyBudget;
  /** Ahorro que no cabe en lo que tiene hoy: por eso el día queda en 0. */
  savingsGapCents: Cents;
  monthlySavingsCents: Cents;
  /** Negativo si el ingreso mensual no cubre pagos fijos + meta. */
  freeMonthlyCents: Cents;
}

/** Presupuesto diario que resultaría hoy con las respuestas. */
export const previewSetup = (draft: SetupDraft, today: LocalDate): SetupPreview => {
  const profile = draftToProfile(draft, today);
  const salary = openingSalary(profile, today);
  const window = budgetWindow(profile, today, salary);
  const until = window.fixedPaymentsUntil;
  const availableCents = profile.openingBalanceCents - (draft.alreadySavedCents ?? 0);
  const pendingFixedCents = reservedCents(profile, today, salary, until, duesFromDraft(draft.fixedPayments ?? [], today, duesHorizon(until)));
  const { pendingCents } = settleMonth(profile, monthOf(today), openingMonth(profile, today));
  const pendingSavingsCents = reservable(pendingCents, availableCents - pendingFixedCents - profile.cushionCents);
  const budget = computeDailyBudget({
    date: today,
    availableCents,
    pendingSavingsCents,
    pendingFixedCents,
    cushionCents: profile.cushionCents,
    daysToCover: window.days,
    windowEnd: window.endDate,
    windowReason: window.reason,
    salaryCents: 0,
    period: profile.fixedIncome && { spentCents: 0, days: window.days },
  });
  const suggestions = setupSuggestions(draft, today);
  return {
    budget,
    savingsGapCents: pendingCents - pendingSavingsCents,
    monthlySavingsCents: monthlySavingsTarget(profile, referenceMonthlyIncome(draft, today)),
    freeMonthlyCents: suggestions.freeMonthlyCents,
  };
};
