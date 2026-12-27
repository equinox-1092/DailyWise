import { addDays, type LocalDate, startOfWeek } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { MonthTotals } from '@/app/features/movements/domain/movement-repository';

export interface WeekRanges {
  /** Lunes de esta semana hasta hoy. */
  current: { from: LocalDate; to: LocalDate };
  /** Los mismos días de la semana pasada: se compara a la misma altura, no contra una semana completa. */
  previous: { from: LocalDate; to: LocalDate };
}

export const weekRanges = (today: LocalDate): WeekRanges => {
  const from = startOfWeek(today);
  return { current: { from, to: today }, previous: { from: addDays(from, -7), to: addDays(today, -7) } };
};

/**
 * Se compara el gasto del día a día: un pago fijo (alquiler, luz) cae en una semana y no en la otra,
 * y compararlo haría creer que el hábito cambió.
 */
export interface WeeklySummary {
  from: LocalDate;
  to: LocalDate;
  /** Gasto sin pagos fijos. */
  dailyCents: Cents;
  fixedCents: Cents;
  incomeCents: Cents;
  unnecessaryCents: Cents;
  previousDailyCents: Cents;
  /** Gasto del día a día de esta semana − el de la semana pasada a la misma altura. */
  changeCents: Cents;
  topCategory: { categoryId: number; spentCents: Cents } | null;
  /** La categoría que más subió frente a la semana pasada. */
  biggestRise: { categoryId: number; riseCents: Cents } | null;
  /** La que más bajó, aunque esta semana no tenga gastos. */
  biggestDrop: { categoryId: number; dropCents: Cents } | null;
}

const dailyByCategory = (t: MonthTotals) =>
  t.byCategory.map((c) => ({ categoryId: c.categoryId, spentCents: c.spentCents - c.fixedCents })).filter((c) => c.spentCents > 0);

export const weeklySummary = (ranges: WeekRanges, current: MonthTotals, previous: MonthTotals): WeeklySummary => {
  const now = dailyByCategory(current);
  const before = new Map(dailyByCategory(previous).map((c) => [c.categoryId, c.spentCents]));
  const top = [...now].sort((a, b) => b.spentCents - a.spentCents)[0] ?? null;
  const rises = now
    .map((c) => ({ categoryId: c.categoryId, riseCents: c.spentCents - (before.get(c.categoryId) ?? 0) }))
    .filter((r) => r.riseCents > 0)
    .sort((a, b) => b.riseCents - a.riseCents);
  const nowById = new Map(now.map((c) => [c.categoryId, c.spentCents]));
  const drops = [...before]
    .map(([categoryId, spent]) => ({ categoryId, dropCents: spent - (nowById.get(categoryId) ?? 0) }))
    .filter((d) => d.dropCents > 0)
    .sort((a, b) => b.dropCents - a.dropCents);
  const dailyCents = current.expenseCents - current.fixedCents;
  const previousDailyCents = previous.expenseCents - previous.fixedCents;
  return {
    ...ranges.current,
    dailyCents,
    fixedCents: current.fixedCents,
    incomeCents: current.incomeCents,
    unnecessaryCents: current.unnecessaryCents,
    previousDailyCents,
    changeCents: dailyCents - previousDailyCents,
    topCategory: top,
    // Sin gasto la semana pasada no hay con qué comparar: nada "subió".
    biggestRise: previousDailyCents > 0 ? (rises[0] ?? null) : null,
    biggestDrop: drops[0] ?? null,
  };
};
