import type { UnitOfWork } from '@/app/shared/application/ports';
import { DomainError } from '@/app/shared/domain/errors';
import { assertNonNegative, type Cents } from '@/app/shared/domain/money';
import { assertCategory } from '@/app/features/categories/application/assert-category';
import { type Category, type CategoryDraft, validateCategory } from '@/app/features/categories/domain/category';
import { fitLimits, limitRows, type LimitRow, totalLeft } from '@/app/features/categories/domain/limits';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';

/** Dinero disponible para el presupuesto y lo gastado en el mes. Lo provee el contexto budget; null si aún no configura su perfil. */
export type BudgetMoney = { maxCents: Cents; byCategory: Parameters<typeof limitRows>[1] } | null;

/** Categorías que el usuario mantiene, con su presupuesto mensual. */
export const makeCategories = ({ categories, uow, budgetMoney }: { categories: CategoryRepository; uow: UnitOfWork; budgetMoney: (userId: number) => Promise<BudgetMoney> }) => {
  /** Subir un límite no puede repartir dinero que no se tiene. Bajarlo, o dejarlo como está, siempre se puede. */
  const assertFits = (before: readonly Category[], after: readonly Category[], money: BudgetMoney) => {
    if (!money) return;
    const left = (list: readonly Category[]) => totalLeft(limitRows(list, money.byCategory));
    if (left(after) > Math.max(left(before), money.maxCents)) throw new DomainError('PRESUPUESTO_EXCEDIDO', 'presupuesto');
  };

  /** Cambia varios límites a la vez, o ninguno. Sin `money` no comprueba que alcance: deshacer vuelve a como estaba. */
  const changeLimits = (userId: number, limits: readonly Pick<Category, 'id' | 'monthlyBudgetCents'>[], money: BudgetMoney): Promise<void> =>
    uow.run(async () => {
      const all = await categories.list(userId, true);
      const next = new Map(limits.map((x) => [x.id, x.monthlyBudgetCents]));
      limits.forEach((x) => assertNonNegative(x.monthlyBudgetCents, 'presupuesto'));
      assertFits(all, all.map((c) => ({ ...c, monthlyBudgetCents: next.get(c.id) ?? c.monthlyBudgetCents })), money);
      for (const { id, monthlyBudgetCents } of limits) {
        const category = all.find((c) => c.id === id);
        if (!category) throw new DomainError('NO_ENCONTRADO');
        await categories.update(userId, id, { ...category, monthlyBudgetCents });
      }
    });

  // El dinero se lee antes de la transacción: calcularlo puede crear los vencimientos que falten.
  const setLimits = async (userId: number, limits: readonly Pick<Category, 'id' | 'monthlyBudgetCents'>[]): Promise<void> => changeLimits(userId, limits, await budgetMoney(userId));

  return {
    listCategories: (userId: number, includeArchived = false) => categories.list(userId, includeArchived),

    async saveCategory(userId: number, id: number | null, draft: CategoryDraft): Promise<void> {
      const money = await budgetMoney(userId);
      await uow.run(async () => {
        const all = await categories.list(userId, true);
        if (id !== null && !all.some((c) => c.id === id)) throw new DomainError('NO_ENCONTRADO');
        const valid = validateCategory(draft, all.filter((c) => c.id !== id).map((c) => c.name));
        const after = id === null ? [...all, { ...valid, id: -1, sortOrder: 0, archived: false }] : all.map((c) => (c.id === id ? { ...c, ...valid } : c));
        assertFits(all, after, money);
        if (id === null) await categories.create(userId, valid);
        else await categories.update(userId, id, valid);
      });
    },

    setLimits,

    /** Hace que lo que queda en los límites sume `targetCents`. Devuelve cómo deshacerlo. */
    async fitLimits(userId: number, rows: readonly LimitRow[], targetCents: Cents): Promise<{ undo: () => Promise<void> }> {
      const changes = fitLimits(rows, targetCents);
      const before = rows.filter((row) => changes.some((x) => x.id === row.id));
      await setLimits(userId, changes);
      return { undo: () => changeLimits(userId, before, null) };
    },

    /** Archivar conserva el historial; la categoría deja de ofrecerse al registrar. Sin ninguna activa no se podrían registrar gastos. */
    setCategoryArchived: (userId: number, id: number, archived: boolean): Promise<void> =>
      uow.run(async () => {
        if (archived && !(await categories.list(userId)).some((c) => c.id !== id)) throw new DomainError('ULTIMA_CATEGORIA');
        await categories.setArchived(userId, id, archived);
      }),

    categoryInUse: (userId: number, id: number) => categories.inUse(userId, id),

    /** Elimina la categoría. Si tiene gastos o pagos fijos, pasan a `to`: nada se queda sin categoría. */
    removeCategory: (userId: number, id: number, to: number | null): Promise<void> =>
      uow.run(async () => {
        if (!(await categories.list(userId, true)).some((c) => c.id === id)) throw new DomainError('NO_ENCONTRADO');
        if (!(await categories.list(userId)).some((c) => c.id !== id)) throw new DomainError('ULTIMA_CATEGORIA');
        if (to === id || (to === null && (await categories.inUse(userId, id)))) throw new DomainError('CATEGORIA_REQUERIDA', 'categoria');
        await assertCategory(categories, userId, to);
        await categories.remove(userId, id, to);
      }),
  };
};
