import { addDays, addMonths, dateInMonth, dayOfMonth, endOfMonth, limaToday, type LocalDate, type MonthKey, monthOf, startOfMonth } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { Clock } from '@/app/shared/application/ports';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import type { MonthFlow, MovementRepository } from '@/app/features/movements/domain/movement-repository';
import { type Advice, buildAdvice } from '@/app/features/insights/domain/advice';
import { weeklySummary, type WeeklySummary, weekRanges } from '@/app/features/insights/domain/weekly-summary';

export interface InsightsDeps {
  clock: Clock;
  movements: MovementRepository;
  categories: CategoryRepository;
}

export interface WeekInsights {
  week: WeeklySummary;
  advice: Advice[];
  /** Lunes a domingo: gasto de cada día y el del mismo día de la semana pasada. */
  days: { date: LocalDate; currentCents: Cents; previousCents: Cents }[];
  /** Nombres de las categorías citadas (incluye archivadas). */
  categoryNames: Record<number, string>;
}

const TREND_MONTHS = 6;

export interface MonthTrend {
  /** Seis meses, del más antiguo al elegido. */
  months: MonthFlow[];
  /** Gasto del mes anterior. Con el mes en curso, solo hasta el mismo día: medio mes contra uno entero engaña. */
  previousCents: Cents;
  partial: boolean;
}

export const makeInsights = ({ clock, movements, categories }: InsightsDeps) => ({
  async monthTrend(userId: number, month: MonthKey): Promise<MonthTrend> {
    const today = limaToday(clock.now());
    const previous = addMonths(month, -1);
    const partial = month === monthOf(today);
    const keys = Array.from({ length: TREND_MONTHS }, (_, i) => addMonths(month, i + 1 - TREND_MONTHS));
    const [flow, before] = await Promise.all([
      movements.monthlyFlow(userId, startOfMonth(keys[0]), endOfMonth(month)),
      movements.totalsBetween(userId, startOfMonth(previous), partial ? dateInMonth(previous, dayOfMonth(today)) : endOfMonth(previous)),
    ]);
    const byMonth = new Map(flow.map((f) => [f.month, f]));
    return {
      months: keys.map((key) => byMonth.get(key) ?? { month: key, incomeCents: 0, expenseCents: 0 }),
      previousCents: before.expenseCents,
      partial,
    };
  },

  async thisWeek(userId: number): Promise<WeekInsights> {
    const today = limaToday(clock.now());
    const ranges = weekRanges(today);
    const [current, previous, month, cats, daily] = await Promise.all([
      movements.totalsBetween(userId, ranges.current.from, ranges.current.to),
      movements.totalsBetween(userId, ranges.previous.from, ranges.previous.to),
      movements.totalsBetween(userId, startOfMonth(monthOf(today)), today),
      categories.list(userId, true),
      movements.dailySpendBetween(userId, ranges.previous.from, addDays(ranges.current.from, 6)),
    ]);
    const spentOn = new Map(daily.map((d) => [d.date, d.cents]));
    const week = weeklySummary(ranges, current, previous);
    return {
      week,
      advice: buildAdvice({ today, week, categories: cats, monthByCategory: month.byCategory }),
      days: Array.from({ length: 7 }, (_, i) => {
        const date = addDays(ranges.current.from, i);
        return { date, currentCents: spentOn.get(date) ?? 0, previousCents: spentOn.get(addDays(date, -7)) ?? 0 };
      }),
      categoryNames: Object.fromEntries(cats.map((c) => [c.id, c.name])),
    };
  },
});

export type InsightsUseCases = ReturnType<typeof makeInsights>;
