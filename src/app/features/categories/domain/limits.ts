import type { Cents } from '@/app/shared/domain/money';
import { type Category, DEFAULT_CATEGORIES } from './category';

/** Una categoría activa y lo gastado este mes, sin sus pagos fijos: esos ya se reservan aparte. */
export type LimitRow = Pick<Category, 'id' | 'name' | 'monthlyBudgetCents'> & { spentCents: Cents };

/** Las categorías activas con lo gastado en el mes. Los pagos fijos no gastan el límite. */
export const limitRows = (categories: readonly Category[], byCategory: readonly { categoryId: number; spentCents: Cents; fixedCents: Cents }[]): LimitRow[] => {
  const spent = new Map(byCategory.map((x) => [x.categoryId, x.spentCents - x.fixedCents]));
  return categories.filter((c) => !c.archived).map(({ id, name, monthlyBudgetCents }) => ({ id, name, monthlyBudgetCents, spentCents: spent.get(id) ?? 0 }));
};

/** Lo que aún se puede gastar en una categoría. Sin límite (0) no aparta nada. */
export const limitLeft = (row: Pick<LimitRow, 'monthlyBudgetCents' | 'spentCents'>): Cents => Math.max(0, row.monthlyBudgetCents - row.spentCents);

export const totalLeft = (rows: readonly LimitRow[]): Cents => rows.reduce((sum, row) => sum + limitLeft(row), 0);

/**
 * El presupuesto del mes. No es el dinero que se tiene: `assignedCents` incluye lo que ya se gastó.
 * assigned − spent + outside = remaining, y available − remaining = unassigned.
 */
export interface BudgetSummary {
  /** Presupuesto mensual: la suma de los límites. */
  assignedCents: Cents;
  /** Todo lo gastado en el mes, sin pagos fijos. */
  spentCents: Cents;
  /** Parte de lo gastado que ningún límite cubría: pasó del suyo o su categoría no tiene. Ya bajó el saldo: no baja otros límites. */
  outsideCents: Cents;
  /** Lo que queda por gastar en los límites. */
  remainingCents: Cents;
  /** Dinero disponible que ningún límite usa. Negativo: los límites prometen más de lo que hay. */
  unassignedCents: Cents;
}

export const budgetSummary = (rows: readonly LimitRow[], spentCents: Cents, availableCents: Cents): BudgetSummary => {
  const assignedCents = rows.reduce((sum, row) => sum + row.monthlyBudgetCents, 0);
  const remainingCents = totalLeft(rows);
  return { assignedCents, spentCents, outsideCents: spentCents - (assignedCents - remainingCents), remainingCents, unassignedCents: availableCents - remainingCents };
};

/** Lo más que puede valer el límite de `id` (null: una nueva). Nunca menos que el que ya tiene: bajarlo siempre se puede. */
export const maxLimit = (rows: readonly LimitRow[], id: number | null, moneyCents: Cents): Cents => {
  const own = rows.find((row) => row.id === id);
  const others = totalLeft(rows.filter((row) => row !== own));
  return Math.max(own?.monthlyBudgetCents ?? 0, Math.max(0, moneyCents - others) + (own?.spentCents ?? 0));
};

const shareOf = (name: string): number => DEFAULT_CATEGORIES.find((c) => c.name === name)?.share ?? 1_000;

/**
 * Límites nuevos para que lo que queda por gastar sume `targetCents`, sin cambiar las proporciones.
 * Al subir no baja ninguno; al bajar no toca los ya agotados. Sin límites puestos, usa el reparto sugerido.
 */
export const fitLimits = (rows: readonly LimitRow[], targetCents: Cents): { id: number; monthlyBudgetCents: Cents }[] => {
  const limited = rows.filter((row) => row.monthlyBudgetCents > 0);
  const used = limited.length > 0 ? limited : rows;
  const left = totalLeft(used);
  const down = targetCents < left;
  const change = down ? targetCents : targetCents - left;
  const parts = used
    .map((row) => ({ row, weight: down ? limitLeft(row) : limited.length > 0 ? row.monthlyBudgetCents : shareOf(row.name) }))
    .filter((x) => x.weight > 0)
    .sort((a, b) => a.weight - b.weight);
  const total = parts.reduce((sum, x) => sum + x.weight, 0);
  let rest = change;
  return parts.map(({ row, weight }, i) => {
    // Los céntimos del redondeo van a la mayor. Un límite de 0 significaría "sin límite".
    const part = i === parts.length - 1 ? rest : Math.max(down ? 1 : 0, Math.floor((change * weight) / total));
    rest -= part;
    return { id: row.id, monthlyBudgetCents: (down ? row.spentCents : Math.max(row.monthlyBudgetCents, row.spentCents)) + part };
  });
};
