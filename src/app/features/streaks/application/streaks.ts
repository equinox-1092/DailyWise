import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import {
  addDays,
  addMonths,
  diffDays,
  endOfMonth,
  type LocalDate,
  limaToday,
  maxDate,
  type MonthKey,
  monthOf,
  startOfMonth,
} from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import type { DailyBudget } from '@/app/features/budget/domain/daily-budget';
import { type FinancialProfile, openingIncomeIn } from '@/app/features/budget/domain/financial-profile';
import type { LedgerRepository, SavingsRepository } from '@/app/features/budget/domain/repositories';
import { monthlySavingsTarget } from '@/app/features/budget/domain/savings';
import { type DayFacts, type DayResult, evaluateDays, PROTECTORS_PER_MONTH } from '@/app/features/streaks/domain/daily-streak';
import {
  firstMonthForMonthlyStreak,
  type MonthOutcome,
  monthOutcome,
  nextMonthlyStreak,
} from '@/app/features/streaks/domain/monthly-streak';
import type { MonthClosure, StreakRepository } from '@/app/features/streaks/domain/streak-repository';

/**
 * shortcut: un retroceso mayor se toma como corregir un reloj que estaba adelantado, así que permite rescatar días de hace
 * más de un mes. Distinguirlos de verdad exige una hora que no dependa del teléfono.
 */
const MAX_REWIND_DAYS = 31;

export interface StreaksDeps {
  clock: Clock;
  uow: UnitOfWork;
  streaks: StreakRepository;
  ledger: LedgerRepository;
  savings: SavingsRepository;
  /** Presupuesto fijado de un día (lo fija si aún no existe). Lo provee el contexto budget. */
  budgetFor: (userId: number, profile: FinancialProfile, date: LocalDate) => Promise<DailyBudget>;
}

export interface StreakSummary {
  today: LocalDate;
  /** Racha diaria hasta ayer: hoy cuenta cuando termina. */
  current: number;
  best: number;
  protectorsLeft: number;
  /** Días de este mes ya evaluados (hasta ayer). */
  thisMonth: DayResult[];
  todayConfirmed: boolean;
  /** "Hoy no gasté" solo se ofrece hoy y si no hay gastos registrados hoy. */
  canConfirmToday: boolean;
  monthly: { current: number; best: number; lastMonth: MonthKey | null; lastOutcome: MonthOutcome | null };
}

export const makeStreaks = ({ clock, uow, streaks, ledger, savings, budgetFor }: StreaksDeps) => {
  const today = () => limaToday(clock.now());

  /** true si el teléfono marca un día anterior al último en que se usó la app. Si no, anota el de hoy. */
  const wentBack = async (userId: number, date: LocalDate): Promise<boolean> => {
    const seen = await streaks.lastSeen(userId);
    if (seen !== null && seen > date && diffDays(date, seen) <= MAX_REWIND_DAYS) return true;
    if (seen !== date) await streaks.markSeen(userId, date);
    return false;
  };

  /** Hechos de cada día en [from, to]. Solo los días con movimientos necesitan su presupuesto. */
  const factsBetween = async (userId: number, profile: FinancialProfile, from: LocalDate, to: LocalDate) => {
    const [activity, budgets, confirmations] = await Promise.all([
      ledger.activityBetween(userId, from, to),
      ledger.snapshotBudgetsBetween(userId, from, to),
      streaks.confirmationsBetween(userId, from, to),
    ]);
    const spentByDay = new Map(activity.map((a) => [a.date, a.spentCents]));
    const budgetByDay = new Map(budgets.map((b) => [b.date, b.budgetCents]));
    const confirmed = new Set(confirmations);
    const days: DayFacts[] = [];
    for (let date = from; date <= to; date = addDays(date, 1)) {
      const spent = spentByDay.get(date);
      const hasMovements = spent !== undefined;
      // Día sin presupuesto fijado (la app no se abrió ese día): se fija ahora, una sola vez.
      const budget = hasMovements ? (budgetByDay.get(date) ?? (await budgetFor(userId, profile, date)).budgetCents) : null;
      days.push({ date, budgetCents: budget, spentCents: spent ?? 0, hasMovements, confirmedNoSpend: confirmed.has(date) });
    }
    return days;
  };

  const closeMonth = async (
    userId: number,
    profile: FinancialProfile,
    month: MonthKey,
    previous: MonthClosure | null,
  ): Promise<MonthClosure> => {
    const facts = await factsBetween(userId, profile, maxDate(startOfMonth(month), profile.openingDate), endOfMonth(month));
    const run = evaluateDays(facts, previous?.dailyStreakEnd ?? 0);
    let savingsOutcome: MonthOutcome | null = null;
    let monthlyStreak = previous?.monthlyStreakEnd ?? 0;
    if (month >= firstMonthForMonthlyStreak(profile.openingDate)) {
      const end = startOfMonth(addMonths(month, 1));
      const [received, savedCents] = await Promise.all([
        ledger.incomeBetween(userId, startOfMonth(month), end),
        savings.monthlyBefore(userId, month, end),
      ]);
      const incomeCents = received + openingIncomeIn(profile, month);
      // Ingreso fijo: se exige la meta completa del mes (no la proporcional a lo cobrado).
      savingsOutcome = monthOutcome({ incomeCents, savedCents, targetCents: monthlySavingsTarget(profile, incomeCents) });
      monthlyStreak = nextMonthlyStreak(monthlyStreak, savingsOutcome);
    }
    const closure: MonthClosure = {
      month,
      dailyStreakEnd: run.streak,
      dailyBestEnd: Math.max(previous?.dailyBestEnd ?? 0, run.best),
      savingsOutcome,
      monthlyStreakEnd: monthlyStreak,
      monthlyBestEnd: Math.max(previous?.monthlyBestEnd ?? 0, monthlyStreak),
    };
    await streaks.saveClosure(userId, closure, clock.now());
    return closure;
  };

  return {
    /** Días evaluados de un mes pasado, para el calendario. Usa los datos actuales: la racha ya cerrada no cambia. */
    async monthDays(userId: number, profile: FinancialProfile, month: MonthKey): Promise<DayResult[]> {
      const from = maxDate(startOfMonth(month), profile.openingDate);
      if (from > endOfMonth(month)) return [];
      const previous = await streaks.closureOf(userId, addMonths(month, -1));
      return evaluateDays(await factsBetween(userId, profile, from, endOfMonth(month)), previous?.dailyStreakEnd ?? 0).days;
    },

    /**
     * Cierra los meses pendientes (quedan fijos) y recalcula el mes en curso hasta ayer.
     * Por eso editar un día de este mes sí cambia la racha, y editar un mes cerrado no.
     */
    async summary(userId: number, profile: FinancialProfile): Promise<StreakSummary> {
      const date = today();
      const month = monthOf(date);
      await wentBack(userId, date);
      await streaks.discardFutureClosures(userId, month, clock.now());
      let closure = await streaks.lastClosure(userId);
      for (let m = closure ? addMonths(closure.month, 1) : monthOf(profile.openingDate); m < month; m = addMonths(m, 1)) {
        closure = await closeMonth(userId, profile, m, closure);
      }
      const from = maxDate(startOfMonth(month), profile.openingDate);
      const yesterday = addDays(date, -1);
      const [facts, spentToday, confirmedToday] = await Promise.all([
        from <= yesterday ? factsBetween(userId, profile, from, yesterday) : Promise.resolve([]),
        ledger.spentOn(userId, date),
        streaks.confirmationsBetween(userId, date, date),
      ]);
      const run = evaluateDays(facts, closure?.dailyStreakEnd ?? 0);
      // Si después de confirmar registró un gasto, el día se juzga contra su presupuesto.
      const todayConfirmed = confirmedToday.length > 0 && spentToday === 0;
      return {
        today: date,
        current: run.streak,
        best: Math.max(closure?.dailyBestEnd ?? 0, run.best),
        protectorsLeft: PROTECTORS_PER_MONTH - run.protectorsUsed,
        thisMonth: run.days,
        todayConfirmed,
        canConfirmToday: !todayConfirmed && spentToday === 0,
        monthly: {
          current: closure?.monthlyStreakEnd ?? 0,
          best: closure?.monthlyBestEnd ?? 0,
          lastMonth: closure?.month ?? null,
          lastOutcome: closure?.savingsOutcome ?? null,
        },
      };
    },

    /** "Hoy no gasté": solo para hoy (no se puede rescatar un día pasado) y sin gastos registrados. */
    confirmNoSpendToday: (userId: number): Promise<void> =>
      uow.run(async () => {
        const date = today();
        if (await wentBack(userId, date)) throw new DomainError('FECHA_ATRASADA');
        if ((await ledger.spentOn(userId, date)) > 0) throw new DomainError('GASTO_REGISTRADO');
        await streaks.confirmNoSpend(userId, date, clock.now());
      }),

    undoConfirmToday: (userId: number) => uow.run(() => streaks.removeConfirmation(userId, today())),
  };
};
