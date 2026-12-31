import { type Assignable, type AssignableInputs, assignableMoney, payPeriodsLeft } from '@/app/features/budget/domain/assignable';
import { budgetWindow } from '@/app/features/budget/domain/budget-window';
import { canAfford, type Affordability } from '@/app/features/budget/domain/affordability';
import { computeDailyBudget, type DailyBudget, type DailyBudgetInputs, remainingToday } from '@/app/features/budget/domain/daily-budget';
import { monthlySavingsTarget, pendingSavings } from '@/app/features/budget/domain/savings';
import { addDays, addMonths, type LocalDate, limaToday, monthOf, startOfMonth } from '@/app/shared/domain/calendar';
import { type FinancialProfile, openingIncomeIn, payDatesBetween } from '@/app/features/budget/domain/financial-profile';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import { dayStatus, type DayStatus } from '@/app/features/budget/domain/traffic-light';
import { ensureOccurrences } from '@/app/features/fixed-payments/application/fixed-occurrences';
import type { Clock } from '@/app/shared/application/ports';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';
import type { MovementRepository } from '@/app/features/movements/domain/movement-repository';
import type { LedgerRepository, ProfileRepository, SavingsRepository } from '@/app/features/budget/domain/repositories';

export interface BudgetDeps {
  clock: Clock;
  profiles: ProfileRepository;
  ledger: LedgerRepository;
  savings: SavingsRepository;
  fixedPayments: FixedPaymentRepository;
  movements: MovementRepository;
  /** Lo que se debe de tarjetas y préstamos y vence hasta `until`, con lo registrado antes de `before`. */
  owed: (userId: number, until: LocalDate, before: LocalDate) => Promise<Cents>;
}

export interface SavingsStatus {
  monthTargetCents: Cents;
  setAsideThisMonthCents: Cents;
  incomeThisMonthCents: Cents;
  /** Lo apartado antes de hoy (ahorro y metas): lo que el monto del día ya descontó de lo que tienes. */
  savedBeforeTodayCents: Cents;
  /** Lo que corresponde apartar ahora según lo cobrado. */
  pendingNowCents: Cents;
  totalSavedCents: Cents;
  /** Lo que se puede retirar aquí: el ahorro que no es de una meta. */
  generalCents: Cents;
}

export interface HomeData {
  today: LocalDate;
  budget: DailyBudget;
  spentTodayCents: Cents;
  remainingCents: Cents;
  balanceCents: Cents;
  status: DayStatus;
  savings: SavingsStatus;
  /** Ingreso fijo: cobro vencido sin registrar. */
  salaryDue: { date: LocalDate; amountCents: Cents } | null;
  /** Si hoy entró dinero: presupuesto estimado para mañana. */
  tomorrowBudgetCents: Cents;
}

/** Cuando el día de cobro cae en feriado o fin de semana, el sueldo llega antes. */
const EARLY_PAY_DAYS = 3;

export const makeBudget = (deps: BudgetDeps) => {
  const { clock, profiles, ledger, savings, fixedPayments, movements, owed } = deps;
  const today = () => limaToday(clock.now());

  /** Entradas del presupuesto como a las 00:00 de `date` (solo datos con fecha < date). */
  const inputsAt = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<DailyBudgetInputs> => {
    const month = monthOf(date);
    const window = budgetWindow(profile, date);
    await ensureOccurrences(fixedPayments, userId, addMonths(month, -1), monthOf(window.fixedPaymentsUntil));
    const [net, savedTotal, incomeMonth, savedMonth, pendingFixed, pendingOwed] = await Promise.all([
      ledger.netBetween(userId, profile.openingDate, date),
      savings.totalBefore(userId, date),
      ledger.incomeBetween(userId, startOfMonth(month), date),
      savings.monthlyBefore(userId, month, date),
      fixedPayments.pendingTotal(userId, window.fixedPaymentsUntil, date),
      owed(userId, window.fixedPaymentsUntil, date),
    ]);
    return {
      date,
      availableCents: profile.openingBalanceCents + net - savedTotal,
      pendingSavingsCents: pendingSavings(profile, incomeMonth + openingIncomeIn(profile, month), savedMonth),
      pendingFixedCents: pendingFixed + pendingOwed,
      cushionCents: profile.cushionCents,
      daysToCover: window.days,
      windowEnd: window.endDate,
      windowReason: window.reason,
    };
  };

  const computeAt = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<DailyBudget> =>
    computeDailyBudget(await inputsAt(userId, profile, date));

  /** Presupuesto de un día: se calcula una vez y queda fijo. Para un día pasado sin cálculo, se fija ahora. */
  const budgetFor = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<DailyBudget> => {
    await ledger.discardFutureSnapshots(userId, date, clock.now());
    const stored = await ledger.getSnapshot(userId, date);
    if (stored) return stored;
    const computed = await computeAt(userId, profile, date);
    await ledger.saveSnapshot(userId, computed, clock.now());
    return (await ledger.getSnapshot(userId, date)) ?? computed;
  };

  const todayBudget = (userId: number, profile: FinancialProfile) => budgetFor(userId, profile, today());

  const savingsStatus = async (userId: number, profile: FinancialProfile, date: LocalDate): Promise<SavingsStatus> => {
    const month = monthOf(date);
    const tomorrow = addDays(date, 1);
    const [received, savedMonth, savedTotal, savedBeforeToday, general] = await Promise.all([
      ledger.incomeBetween(userId, startOfMonth(month), tomorrow),
      savings.monthlyBefore(userId, month, tomorrow),
      savings.totalBefore(userId, tomorrow),
      savings.totalBefore(userId, date),
      savings.generalTotal(userId),
    ]);
    const income = received + openingIncomeIn(profile, month);
    return {
      monthTargetCents: monthlySavingsTarget(profile, income),
      setAsideThisMonthCents: Math.max(0, savedMonth),
      incomeThisMonthCents: income,
      pendingNowCents: pendingSavings(profile, income, savedMonth),
      totalSavedCents: savedTotal,
      savedBeforeTodayCents: savedBeforeToday,
      generalCents: general,
    };
  };

  const salaryDue = async (userId: number, profile: FinancialProfile, date: LocalDate) => {
    if (!profile.fixedIncome) return null;
    const lastPay = payDatesBetween(profile.fixedIncome.schedule, addDays(date, -40), date).at(-1);
    // Si el cobro fue antes de configurar, ya está dentro del saldo inicial. El de ese mismo día, salvo que dijera que no.
    if (!lastPay || lastPay < profile.openingDate) return null;
    if (lastPay === profile.openingDate && profile.openingIncomeCents !== 0) return null;
    const { amountCents } = profile.fixedIncome;
    const [received, early] = await Promise.all([
      ledger.incomeBetween(userId, lastPay, addDays(date, 1)),
      ledger.incomeBetween(userId, addDays(lastPay, -EARLY_PAY_DAYS), lastPay),
    ]);
    // Antes del día de cobro solo cuenta un ingreso que parezca el sueldo: S/ 20 de un amigo no lo son.
    return received > 0 || early * 2 >= amountCents ? null : { date: lastPay, amountCents };
  };

  /** Lo que hace falta para `assignableMoney`. No depende de la meta de ahorro: sirve para probar otra sin volver a leer. */
  const assignableInputs = async (userId: number, profile: FinancialProfile): Promise<AssignableInputs> => {
    const date = today();
    const month = monthOf(date);
    const before = addDays(date, 1);
    const ends = [budgetWindow(profile, date).fixedPaymentsUntil, ...payPeriodsLeft(profile, date).map((p) => p.end)];
    await ensureOccurrences(fixedPayments, userId, addMonths(month, -1), monthOf(ends[ends.length - 1]));
    const [net, savedTotal, received, savedMonth, due, pendingUntil] = await Promise.all([
      ledger.netBetween(userId, profile.openingDate, before),
      savings.totalBefore(userId, before),
      ledger.incomeBetween(userId, startOfMonth(month), before),
      savings.monthlyBefore(userId, month, before),
      salaryDue(userId, profile, date),
      Promise.all(ends.map(async (end) => (await fixedPayments.pendingTotal(userId, end, before)) + (await owed(userId, end, before)))),
    ]);
    return {
      balanceCents: profile.openingBalanceCents + net,
      savedCents: savedTotal,
      incomeThisMonthCents: received + openingIncomeIn(profile, month),
      setAsideThisMonthCents: savedMonth,
      salaryDueCents: due?.amountCents ?? 0,
      pendingUntil,
    };
  };

  return {
    today,
    todayBudget,
    budgetFor,
    savingsStatus,
    pendingSalary: (userId: number, profile: FinancialProfile) => salaryDue(userId, profile, today()),

    async home(userId: number, profile: FinancialProfile): Promise<HomeData> {
      const date = today();
      const tomorrow = addDays(date, 1);
      const [budget, spent, net, totals, savingsInfo, due, next] = await Promise.all([
        todayBudget(userId, profile),
        ledger.spentOn(userId, date),
        ledger.netBetween(userId, profile.openingDate, tomorrow),
        movements.totalsBetween(userId, startOfMonth(monthOf(date)), date),
        savingsStatus(userId, profile, date),
        salaryDue(userId, profile, date),
        computeAt(userId, profile, tomorrow),
      ]);
      return {
        today: date,
        budget,
        spentTodayCents: spent,
        remainingCents: remainingToday(budget, spent),
        balanceCents: profile.openingBalanceCents + net,
        status: dayStatus({
          budgetCents: budget.budgetCents,
          shortfallCents: budget.shortfallCents,
          spentTodayCents: spent,
          monthExpensesCents: totals.expenseCents,
          monthUnnecessaryCents: totals.unnecessaryCents,
        }),
        savings: savingsInfo,
        salaryDue: due,
        tomorrowBudgetCents: next.budgetCents,
      };
    },

    /**
     * Lo disponible hoy y, si no se registra nada más, en los días siguientes. Para el widget: sigue bien al cambiar
     * el día aunque la app no se abra. No guarda nada de los días futuros.
     */
    async forecast(userId: number, profile: FinancialProfile, days: number): Promise<{ date: LocalDate; cents: Cents }[]> {
      const date = today();
      const [budget, spent] = await Promise.all([todayBudget(userId, profile), ledger.spentOn(userId, date)]);
      const result = [{ date, cents: remainingToday(budget, spent) }];
      for (let i = 1; i < days; i += 1) {
        const next = await computeAt(userId, profile, addDays(date, i));
        result.push({ date: next.date, cents: next.budgetCents });
      }
      return result;
    },

    /** "¿Me alcanza?": simula una compra hoy. No guarda nada (ni movimiento ni presupuesto de mañana). */
    async canIAfford(userId: number, profile: FinancialProfile, priceCents: Cents): Promise<Affordability> {
      assertAmount(priceCents);
      const date = today();
      const [budget, spent, tomorrow] = await Promise.all([
        todayBudget(userId, profile),
        ledger.spentOn(userId, date),
        inputsAt(userId, profile, addDays(date, 1)),
      ]);
      return canAfford(priceCents, remainingToday(budget, spent), tomorrow);
    },

    /** Dinero para repartir entre las categorías este mes, con todo lo registrado hasta ahora. */
    async assignable(userId: number, profile: FinancialProfile): Promise<Assignable> {
      return assignableMoney(profile, today(), await assignableInputs(userId, profile));
    },

    assignableInputs,

    /** Tras cambiar el perfil: el presupuesto de hoy se recalcula con el perfil nuevo. */
    async recomputeToday(userId: number, profile: FinancialProfile): Promise<DailyBudget> {
      await ledger.deleteSnapshot(userId, today());
      return todayBudget(userId, profile);
    },

    async loadProfile(userId: number): Promise<FinancialProfile | null> {
      return (await profiles.get(userId)).profile;
    },
  };
};

export type BudgetUseCases = ReturnType<typeof makeBudget>;
