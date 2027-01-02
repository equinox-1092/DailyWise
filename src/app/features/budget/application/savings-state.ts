import { type FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import type { LedgerRepository, SavingsMark, SavingsRepository } from '@/app/features/budget/domain/repositories';
import { GRACE_DAYS, incomeByPayMonth, openingIncomeIn } from '@/app/features/budget/domain/salary';
import { type MonthFacts, monthlySavingsTarget, type MonthStart, savingsDueSoFar, setAsideIn, type SettledMonth, settleMonth } from '@/app/features/budget/domain/savings';
import { addDays, addMonths, endOfMonth, type LocalDate, maxDate, type MonthKey, monthOf, startOfMonth } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';

/** Para saber a qué cobro pertenece un ingreso hay que ver también los del cobro anterior. */
const LOOK_BACK_DAYS = 45;
const EMPTY: MonthStart = { carriedCents: 0, advanceCents: 0, waivedCents: 0, countedCents: 0 };

/** Cómo va el ahorro de un mes. */
export interface SavingsMonth {
  start: MonthStart;
  facts: MonthFacts;
  settled: SettledMonth;
  /** Meta del mes, sin lo ahorrado antes que se decidió contar: la que tenía al terminar, si después cambió. */
  targetCents: Cents;
  /** Cuánto creció el ahorro para este mes: sin lo que pagó meses anteriores y con lo que se adelantó. */
  savedCents: Cents;
  /** Lo que falta apartar que, los primeros días, todavía completa el mes anterior. */
  toLastMonthCents: Cents;
  /** Retirar más que esto toca lo apartado este mes. */
  olderCents: Cents;
}

/**
 * El libro del ahorro, mes a mes. Lo usan Inicio, el monto del día, Categorías y Racha: si cada uno hiciera su cuenta,
 * mostrarían cifras distintas del mismo dinero. Se puede usar dentro de `uow.run`.
 */
export const makeSavingsState = ({ ledger, savings }: { ledger: LedgerRepository; savings: SavingsRepository }) => {
  const startMark = async (userId: number, profile: FinancialProfile, month: MonthKey): Promise<SavingsMark & { orphan: boolean }> => {
    const mark = await savings.lastMark(userId, month);
    if (mark) return { ...mark, orphan: false };
    const blank = { ...EMPTY, lastTargetCents: null };
    // Solo hay anotaciones de meses que aún no llegan: el reloj estuvo adelantado. Lo de antes no debe aparecer de golpe.
    if (month >= monthOf(profile.openingDate) && (await savings.hasMarkAfter(userId, month))) return { month, ...blank, orphan: true };
    return { month: monthOf(profile.openingDate), ...blank, orphan: false };
  };

  /** `month` con lo registrado antes de `before`. `arrived`: cuenta además el sueldo que llegó ese mismo día. */
  const at = async (userId: number, profile: FinancialProfile, month: MonthKey, before: LocalDate, arrived = false): Promise<SavingsMonth> => {
    const mark = await startMark(userId, profile, month);
    const from = maxDate(addDays(startOfMonth(mark.month), -LOOK_BACK_DAYS), profile.openingDate);
    const [days, moves, olderCents, now, closed] = await Promise.all([
      ledger.incomeByDay(userId, from, arrived ? before : addDays(before, -1)),
      mark.month < month ? savings.movesByMonth(userId, startOfMonth(mark.month), startOfMonth(month)) : Promise.resolve([]),
      savings.generalBefore(userId, startOfMonth(mark.month)),
      savings.monthMoves(userId, month, before),
      savings.lastMark(userId, addMonths(month, 1)),
    ]);
    const parts = incomeByPayMonth(profile, arrived ? days.map((d) => (d.date === before ? { ...d, totalCents: d.cents } : d)) : days);
    const total = (m: MonthKey, late: boolean, until: LocalDate) => parts.reduce((sum, p) => (p.month === m && p.late === late && p.date <= until ? sum + p.cents : sum), 0);
    const factsOf = (m: MonthKey, start: MonthStart, setAsideCents: Cents): MonthFacts => ({
      ...start,
      incomeCents: openingIncomeIn(profile, m) + total(m, false, before),
      lateIncomeCents: total(m, true, before),
      nextIncomeCents: openingIncomeIn(profile, addMonths(m, 1)) + total(addMonths(m, 1), false, endOfMonth(m)),
      graceIncomeCents: total(addMonths(m, 1), true, addDays(endOfMonth(m), GRACE_DAYS)),
      setAsideCents,
    });
    const byMonth = new Map(moves.map((x) => [x.month, x]));
    let start: MonthStart = { carriedCents: mark.carriedCents, advanceCents: mark.advanceCents, waivedCents: mark.waivedCents, countedCents: mark.countedCents };
    let older = olderCents;
    for (let m = mark.month; m < month; m = addMonths(m, 1)) {
      const { inCents, outCents } = byMonth.get(m) ?? { inCents: 0, outCents: 0 };
      start = settleMonth(profile, m, factsOf(m, start, setAsideIn({ inCents, outCents, previousCents: older }))).carry;
      older += inCents - outCents;
    }
    const facts = factsOf(month, start, setAsideIn(now));
    const settled = settleMonth(profile, month, facts);
    const own = closed?.month === addMonths(month, 1) ? closed.lastTargetCents : null;
    return {
      start,
      facts,
      settled,
      targetCents: own ?? Math.max(0, monthlySavingsTarget(profile, facts.incomeCents, month) - settled.countedOwnCents),
      savedCents: now.inCents - now.outCents - settled.elsewhereCents,
      toLastMonthCents: Math.min(settled.pendingCents, settled.arrearsCents + Math.max(0, savingsDueSoFar(profile, total(month, true, addDays(startOfMonth(month), GRACE_DAYS - 1)), month) - start.waivedCents)),
      olderCents: Math.max(0, now.previousCents - now.outCents),
    };
  };

  /** Lo anotado de `month`, o lo que corresponde anotar. */
  const markFor = async (userId: number, profile: FinancialProfile, month: MonthKey, before: LocalDate): Promise<SavingsMark> => {
    const last = await savings.lastMark(userId, month);
    if (last?.month === month) return last;
    return { month, ...(await at(userId, profile, month, before)).start, lastTargetCents: null };
  };

  /**
   * Guarda con qué empezó un mes. Dentro de `uow.run`. Si el anterior no tenía anotación, también la guarda: mientras se puede
   * completar, se juzga con lo que ya debía.
   */
  const save = async (userId: number, profile: FinancialProfile, mark: SavingsMark, before: LocalDate): Promise<void> => {
    const previous = addMonths(mark.month, -1);
    if (previous >= monthOf(profile.openingDate) && (await savings.lastMark(userId, previous))?.month !== previous) {
      await savings.saveMark(userId, await markFor(userId, profile, previous, before));
    }
    await savings.saveMark(userId, mark);
  };

  return { at, markFor, startMark, save };
};

export type SavingsState = ReturnType<typeof makeSavingsState>;
