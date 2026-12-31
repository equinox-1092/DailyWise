import type { UnitOfWork } from '@/app/shared/application/ports';
import { DomainError } from '@/app/shared/domain/errors';
import { assertNonNegative, type Cents } from '@/app/shared/domain/money';
import { assertCategory } from '@/app/features/categories/application/assert-category';
import { type Category, type CategoryDraft, validateCategory } from '@/app/features/categories/domain/category';
import { fitLimits, type LimitRow } from '@/app/features/categories/domain/limits';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';

/** Categorías que el usuario mantiene, con su presupuesto mensual. */
export const makeCategories = ({ categories, uow }: { categories: CategoryRepository; uow: UnitOfWork }) => {
  /** Cambia varios límites a la vez, o ninguno. */
  const setLimits = (userId: number, limits: readonly Pick<Category, 'id' | 'monthlyBudgetCents'>[]): Promise<void> =>
    uow.run(async () => {
      const all = await categories.list(userId, true);
      for (const { id, monthlyBudgetCents } of limits) {
        const category = all.find((c) => c.id === id);
        if (!category) throw new DomainError('NO_ENCONTRADO');
        assertNonNegative(monthlyBudgetCents, 'presupuesto');
        await categories.update(userId, id, { ...category, monthlyBudgetCents });
      }
    });

  return {
    listCategories: (userId: number, includeArchived = false) => categories.list(userId, includeArchived),

    saveCategory: (userId: number, id: number | null, draft: CategoryDraft): Promise<void> =>
      uow.run(async () => {
        const all = await categories.list(userId, true);
        if (id !== null && !all.some((c) => c.id === id)) throw new DomainError('NO_ENCONTRADO');
        const valid = validateCategory(draft, all.filter((c) => c.id !== id).map((c) => c.name));
        if (id === null) await categories.create(userId, valid);
        else await categories.update(userId, id, valid);
      }),

    setLimits,

    /** Hace que lo que queda en los límites sume `targetCents`. Devuelve cómo deshacerlo. */
    async fitLimits(userId: number, rows: readonly LimitRow[], targetCents: Cents): Promise<{ undo: () => Promise<void> }> {
      const changes = fitLimits(rows, targetCents);
      const before = rows.filter((row) => changes.some((x) => x.id === row.id));
      await setLimits(userId, changes);
      return { undo: () => setLimits(userId, before) };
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
