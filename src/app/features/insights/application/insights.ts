import { limaToday, monthOf, startOfMonth } from '@/app/shared/domain/calendar';
import type { Clock } from '@/app/shared/application/ports';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import type { MovementRepository } from '@/app/features/movements/domain/movement-repository';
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
  /** Nombres de las categorías citadas (incluye archivadas). */
  categoryNames: Record<number, string>;
}

export const makeInsights = ({ clock, movements, categories }: InsightsDeps) => ({
  async thisWeek(userId: number): Promise<WeekInsights> {
    const today = limaToday(clock.now());
    const ranges = weekRanges(today);
    const [current, previous, month, cats] = await Promise.all([
      movements.totalsBetween(userId, ranges.current.from, ranges.current.to),
      movements.totalsBetween(userId, ranges.previous.from, ranges.previous.to),
      movements.totalsBetween(userId, startOfMonth(monthOf(today)), today),
      categories.list(userId, true),
    ]);
    const week = weeklySummary(ranges, current, previous);
    return {
      week,
      advice: buildAdvice({ today, week, categories: cats, monthByCategory: month.byCategory }),
      categoryNames: Object.fromEntries(cats.map((c) => [c.id, c.name])),
    };
  },
});

export type InsightsUseCases = ReturnType<typeof makeInsights>;
