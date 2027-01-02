import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import {
  addDays,
  addMonths,
  diffDays,
  endOfMonth,
  dayOfMonth,
  type LocalDate,
  limaToday,
  maxDate,
  type MonthKey,
  monthOf,
  startOfMonth,
} from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import { DomainError } from '@/app/shared/domain/errors';
import type { DailyBudget } from '@/app/features/budget/domain/daily-budget';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { GRACE_DAYS } from '@/app/features/budget/domain/salary';
import type { LedgerRepository } from '@/app/features/budget/domain/repositories';
import type { SavingsMonth } from '@/app/features/budget/application/savings-state';
import { type DayFacts, type DayResult, evaluateDays, PROTECTORS_PER_MONTH } from '@/app/features/streaks/domain/daily-streak';
import {
  firstMonthForMonthlyStreak,
  type MonthOutcome,
  monthOutcome,
  nextMonthlyStreak,
} from '@/app/features/streaks/domain/monthly-streak';
import type { MonthClosure, StreakRepository } from '@/app/features/streaks/domain/streak-repository';

/** Un retroceso mayor se toma como corregir un reloj que estaba adelantado. */
const MAX_REWIND_DAYS = 31;
/** Un salto mayor hacia adelante puede ser el reloj: se recuerda el último día anterior, que sí pasó de verdad. */
const JUMP_DAYS = 7;

export interface StreaksDeps {
  clock: Clock;
  uow: UnitOfWork;
  streaks: StreakRepository;
  ledger: LedgerRepository;
  /** Cómo quedó el ahorro de un mes. Lo provee el contexto budget. */
  savingsMonth: (userId: number, profile: FinancialProfile, month: MonthKey) => Promise<SavingsMonth>;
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
  /** Ayer, si quedó sin registros y aún se puede decir que no se gastó. */
  yesterdayToConfirm: LocalDate | null;
  monthly: { current: number; best: number; lastMonth: MonthKey | null; lastOutcome: MonthOutcome | null };
  /** El mes que acaba de terminar aún se puede completar, y falta apartar esto. null: ya cerró o ya cumplió. */
  completing: { month: MonthKey; missingCents: Cents } | null;
}

export const makeStreaks = ({ clock, uow, streaks, ledger, savingsMonth, budgetFor }: StreaksDeps) => {
  const today = () => limaToday(clock.now());

  /** `back`: el teléfono marca un día que ya pasó. `mark`: anotar el de hoy, si hace falta. */
  const clockCheck = async (userId: number, date: LocalDate): Promise<{ back: boolean; mark: (() => Promise<void>) | null }> => {
    const { seen, trusted } = await streaks.lastSeen(userId);
    if (seen === date) return { back: trusted !== null && date < trusted, mark: null };
    // Corregir el reloj no puede llevar a un día anterior al último que se usó de verdad.
    if (seen !== null && seen > date && (diffDays(date, seen) <= MAX_REWIND_DAYS || (trusted !== null && date < trusted))) return { back: true, mark: null };
    const jumped = seen !== null && diffDays(seen, date) > JUMP_DAYS;
    return { back: false, mark: () => streaks.markSeen(userId, date, trusted ?? (jumped ? seen : null)) };
  };

  /**
   * Hechos de cada día en [from, to]. Solo los días con movimientos necesitan su presupuesto. Los que pudieron recibir el
   * sueldo pasan por `budgetFor`: si se anotó después con esa fecha, su monto ya no es el de antes de cobrar.
   */
  const factsBetween = async (userId: number, profile: FinancialProfile, from: LocalDate, to: LocalDate) => {
    const [activity, budgets, confirmations, incomes] = await Promise.all([
      ledger.activityBetween(userId, from, to),
      ledger.snapshotBudgetsBetween(userId, from, to),
      streaks.confirmationsBetween(userId, from, to),
      ledger.incomeByDay(userId, from, to),
    ]);
    const incomeByDay = new Map(incomes.map((i) => [i.date, i.totalCents]));
    const salaryByDay = new Map(budgets.map((b) => [b.date, b.salaryCents]));
    const byDay = new Map(activity.map((a) => [a.date, a]));
    const budgetByDay = new Map(budgets.map((b) => [b.date, b.budgetCents]));
    const confirmed = new Set(confirmations);
    const days: DayFacts[] = [];
    for (let date = from; date <= to; date = addDays(date, 1)) {
      const day = byDay.get(date);
      const hasMovements = day !== undefined;
      // Día sin presupuesto fijado (la app no se abrió ese día): se fija ahora, una sola vez.
      let budget = hasMovements ? (budgetByDay.get(date) ?? null) : null;
      const income = incomeByDay.get(date) ?? 0;
      const salary = salaryByDay.get(date) ?? 0;
      // También si se borró o cambió el ingreso que subió ese día: si no, uno falso salvaría la racha.
      if (day && (budget === null || (income > 0 && day.spentCents > budget) || (salary > 0 && salary !== income))) budget = await judgedBudget(userId, profile, date);
      // Anotarlo hasta el día siguiente vale: después, un gasto de un céntimo rescataría cualquier día perdido.
      const late = day !== undefined && limaToday(day.firstAt) > addDays(date, 1);
      days.push({ date, budgetCents: budget, spentCents: day?.spentCents ?? 0, hasMovements, confirmedNoSpend: confirmed.has(date), late });
    }
    return days;
  };

  /** El monto con el que se juzga un día: lo fija si hace falta. */
  const judgedBudget = async (userId: number, profile: FinancialProfile, date: LocalDate) => {
    const { budgetCents } = await budgetFor(userId, profile, date);
    return (await ledger.snapshotBudgetsBetween(userId, date, date))[0]?.budgetCents ?? budgetCents;
  };

  /** Rachas al terminar un mes. No lo guarda: eso se hace pasado el margen. */
  const monthResult = async (
    userId: number,
    profile: FinancialProfile,
    month: MonthKey,
    previous: MonthClosure | null,
  ): Promise<{ closure: MonthClosure; missingCents: Cents }> => {
    const facts = await factsBetween(userId, profile, maxDate(startOfMonth(month), profile.openingDate), endOfMonth(month));
    const run = evaluateDays(facts, previous?.dailyStreakEnd ?? 0);
    let savingsOutcome: MonthOutcome | null = null;
    let monthlyStreak = previous?.monthlyStreakEnd ?? 0;
    let missingCents = 0;
    if (month >= firstMonthForMonthlyStreak(profile.openingDate)) {
      // Ingreso fijo: se exige la meta completa del mes (no la proporcional a lo cobrado). Lo atrasado se paga primero.
      const { facts: money, targetCents, savedCents, settled } = await savingsMonth(userId, profile, month);
      savingsOutcome = monthOutcome({ incomeCents: money.incomeCents + money.lateIncomeCents, savedCents, targetCents });
      monthlyStreak = nextMonthlyStreak(monthlyStreak, savingsOutcome);
      if (savingsOutcome !== null && savingsOutcome !== 'CUMPLIDO') missingCents = settled.arrearsCents + Math.max(0, targetCents - savedCents);
    }
    const closure: MonthClosure = {
      month,
      dailyStreakEnd: run.streak,
      dailyBestEnd: Math.max(previous?.dailyBestEnd ?? 0, run.best),
      savingsOutcome,
      monthlyStreakEnd: monthlyStreak,
      monthlyBestEnd: Math.max(previous?.monthlyBestEnd ?? 0, monthlyStreak),
    };
    return { closure, missingCents };
  };

  /** Ayer se puede completar hoy, igual que se puede anotar un gasto de ayer. Con algún movimiento, el día ya se juzga solo. */
  const yesterdayOpen = async (userId: number, profile: FinancialProfile): Promise<LocalDate | null> => {
    const date = addDays(today(), -1);
    if (date < profile.openingDate) return null;
    const [activity, confirmed] = await Promise.all([ledger.activityBetween(userId, date, date), streaks.confirmationsBetween(userId, date, date)]);
    return activity.length === 0 && confirmed.length === 0 ? date : null;
  };

  /** Dentro de `uow.run`. Con el reloj atrasado no se marca ningún día. */
  const assertClock = async (userId: number) => {
    const { back, mark } = await clockCheck(userId, today());
    if (back) throw new DomainError('FECHA_ATRASADA');
    await mark?.();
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
     * Cierra los meses pendientes (quedan fijos, pasado el margen) y recalcula el mes en curso hasta ayer.
     * Por eso editar un día de este mes sí cambia la racha, y editar un mes cerrado no.
     */
    async summary(userId: number, profile: FinancialProfile): Promise<StreakSummary> {
      const date = today();
      const month = monthOf(date);
      const now = clock.now();
      const { back, mark } = await clockCheck(userId, date);
      if (mark) await uow.run(mark);
      if (await streaks.hasFutureClosures(userId, month, now)) await uow.run(() => streaks.discardFutureClosures(userId, month, now));
      let closure = await streaks.lastClosure(userId);
      let completing: StreakSummary['completing'] = null;
      /** El último mes que ya se puede dar por terminado: mientras el otro se puede completar, la racha mensual no se corta. */
      let settled = closure;
      for (let m = closure ? addMonths(closure.month, 1) : monthOf(profile.openingDate); m < month; m = addMonths(m, 1)) {
        const result: Awaited<ReturnType<typeof monthResult>> = await monthResult(userId, profile, m, closure);
        const { closure: ended } = result;
        // Los primeros días del mes, el anterior sigue abierto: da tiempo a anotar el último día y completar el ahorro.
        if (addMonths(m, 1) === month && dayOfMonth(date) <= GRACE_DAYS) completing = result.missingCents > 0 ? { month: m, missingCents: result.missingCents } : null;
        else await uow.run(() => streaks.saveClosure(userId, ended, now));
        closure = ended;
        if (!completing) settled = ended;
      }
      const from = maxDate(startOfMonth(month), profile.openingDate);
      const yesterday = addDays(date, -1);
      const [facts, spentToday, confirmedToday, yesterdayToConfirm] = await Promise.all([
        from <= yesterday ? factsBetween(userId, profile, from, yesterday) : Promise.resolve([]),
        ledger.spentOn(userId, date),
        streaks.confirmationsBetween(userId, date, date),
        back ? null : yesterdayOpen(userId, profile),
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
        yesterdayToConfirm,
        monthly: {
          current: settled?.monthlyStreakEnd ?? 0,
          best: settled?.monthlyBestEnd ?? 0,
          lastMonth: settled?.month ?? null,
          lastOutcome: settled?.savingsOutcome ?? null,
        },
        completing,
      };
    },

    /** "Hoy no gasté": sin gastos registrados. */
    confirmNoSpendToday: (userId: number): Promise<void> =>
      uow.run(async () => {
        const date = today();
        await assertClock(userId);
        if ((await ledger.spentOn(userId, date)) > 0) throw new DomainError('GASTO_REGISTRADO');
        await streaks.confirmNoSpend(userId, date, clock.now());
      }),

    /** "Ayer no gasté nada". `date`: el día que se preguntó; si ya pasó la medianoche, no se marca otro. */
    confirmNoSpendYesterday: (userId: number, profile: FinancialProfile, date: LocalDate): Promise<void> =>
      uow.run(async () => {
        await assertClock(userId);
        if (date !== addDays(today(), -1) || date < profile.openingDate) throw new DomainError('DIA_CERRADO');
        if ((await ledger.activityBetween(userId, date, date)).length > 0) throw new DomainError('GASTO_REGISTRADO');
        await streaks.confirmNoSpend(userId, date, clock.now());
      }),

    undoConfirm: (userId: number, date: LocalDate) => uow.run(() => streaks.removeConfirmation(userId, date)),
  };
};
