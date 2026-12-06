import { dayOfMonth, daysInMonth, type LocalDate, monthOf } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { Category } from '@/app/features/categories/domain/category';
import type { CategoryTotal } from '@/app/features/movements/domain/movement-repository';
import type { WeeklySummary } from '@/app/features/insights/domain/weekly-summary';

/** Consejos por reglas: cada uno cita las cifras del propio usuario. */
export type Advice =
  | { kind: 'RITMO_CATEGORIA'; categoryId: number; spentCents: Cents; projectedCents: Cents; budgetCents: Cents; daysLeft: number }
  | { kind: 'SEMANA_SUBE'; changeCents: Cents; categoryId: number | null; riseCents: Cents }
  | { kind: 'INNECESARIO_SEMANA'; unnecessaryCents: Cents }
  | { kind: 'SEMANA_BAJA'; savedCents: Cents };

export const MAX_ADVICE = 3;
/** Por debajo de esto, una diferencia es ruido (S/ 20). */
const MIN_RELEVANT_CENTS = 2_000;
/** Proyectar con menos días de datos engaña: un gasto grande el día 2 no es un ritmo. */
const MIN_DAYS_FOR_PACE = 7;

export interface AdviceInputs {
  today: LocalDate;
  week: WeeklySummary;
  categories: Category[];
  /** Gasto del mes en curso por categoría, hasta hoy. */
  monthByCategory: CategoryTotal[];
}

const paceAdvice = ({ today, categories, monthByCategory }: AdviceInputs): Advice | null => {
  const elapsed = dayOfMonth(today);
  if (elapsed < MIN_DAYS_FOR_PACE) return null;
  const total = daysInMonth(monthOf(today));
  const byId = new Map(monthByCategory.map((c) => [c.categoryId, c]));
  const worst = categories
    .filter((c) => !c.archived && c.monthlyBudgetCents > 0)
    .map((c) => {
      const t = byId.get(c.id);
      const spentCents = t?.spentCents ?? 0;
      const fixedCents = t?.fixedCents ?? 0;
      // Solo el gasto del día a día tiene ritmo; un pago fijo ya pagado se suma tal cual.
      return { c, spentCents, projectedCents: Math.round(((spentCents - fixedCents) / elapsed) * total) + fixedCents };
    })
    // Ya pasado lo muestra el semáforo de la categoría; aquí solo lo que aún se puede corregir.
    .filter((x) => x.spentCents <= x.c.monthlyBudgetCents && x.projectedCents - x.c.monthlyBudgetCents >= MIN_RELEVANT_CENTS)
    .sort((a, b) => b.projectedCents - b.c.monthlyBudgetCents - (a.projectedCents - a.c.monthlyBudgetCents))[0];
  if (!worst) return null;
  return {
    kind: 'RITMO_CATEGORIA',
    categoryId: worst.c.id,
    spentCents: worst.spentCents,
    projectedCents: worst.projectedCents,
    budgetCents: worst.c.monthlyBudgetCents,
    daysLeft: total - elapsed,
  };
};

/** Hasta 3 consejos, en orden fijo de importancia. Sin datos de la semana, ninguno. */
export const buildAdvice = (inputs: AdviceInputs): Advice[] => {
  const { week } = inputs;
  const out: Advice[] = [];
  const pace = paceAdvice(inputs);
  if (pace) out.push(pace);
  if (week.previousDailyCents > 0 && week.changeCents >= MIN_RELEVANT_CENTS && week.changeCents * 4 >= week.previousDailyCents) {
    out.push({
      kind: 'SEMANA_SUBE',
      changeCents: week.changeCents,
      categoryId: week.biggestRise?.categoryId ?? null,
      riseCents: week.biggestRise?.riseCents ?? 0,
    });
  }
  if (week.unnecessaryCents >= MIN_RELEVANT_CENTS && week.unnecessaryCents * 5 >= week.dailyCents + week.fixedCents) {
    out.push({ kind: 'INNECESARIO_SEMANA', unnecessaryCents: week.unnecessaryCents });
  }
  if (week.previousDailyCents > 0 && -week.changeCents >= MIN_RELEVANT_CENTS) {
    out.push({ kind: 'SEMANA_BAJA', savedCents: -week.changeCents });
  }
  return out.slice(0, MAX_ADVICE);
};
