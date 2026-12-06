import { type CategoryDraft, validateCategory } from '@/app/features/categories/domain/category';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';

/** Categorías que el usuario mantiene, con su presupuesto mensual. */
export const makeCategories = ({ categories }: { categories: CategoryRepository }) => {
  const otherNames = async (userId: number, exceptId: number | null) =>
    (await categories.list(userId, true)).filter((c) => c.id !== exceptId).map((c) => c.name);

  return {
    listCategories: (userId: number, includeArchived = false) => categories.list(userId, includeArchived),

    async saveCategory(userId: number, id: number | null, draft: CategoryDraft): Promise<void> {
      const valid = validateCategory(draft, await otherNames(userId, id));
      if (id === null) await categories.create(userId, valid);
      else await categories.update(userId, id, valid);
    },

    /** Archivar conserva el historial; la categoría deja de ofrecerse al registrar. */
    setCategoryArchived: (userId: number, id: number, archived: boolean) =>
      categories.setArchived(userId, id, archived),
  };
};
