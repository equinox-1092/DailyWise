import type { UnitOfWork } from '@/app/shared/application/ports';
import { DomainError } from '@/app/shared/domain/errors';
import { type CategoryDraft, validateCategory } from '@/app/features/categories/domain/category';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';

/** Categorías que el usuario mantiene, con su presupuesto mensual. */
export const makeCategories = ({ categories, uow }: { categories: CategoryRepository; uow: UnitOfWork }) => {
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

    /** Archivar conserva el historial; la categoría deja de ofrecerse al registrar. Sin ninguna activa no se podrían registrar gastos. */
    setCategoryArchived: (userId: number, id: number, archived: boolean): Promise<void> =>
      uow.run(async () => {
        if (archived && !(await categories.list(userId)).some((c) => c.id !== id)) throw new DomainError('ULTIMA_CATEGORIA');
        await categories.setArchived(userId, id, archived);
      }),
  };
};
