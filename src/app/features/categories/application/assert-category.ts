import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import { DomainError } from '@/app/shared/domain/errors';

/** La categoría debe ser del usuario y estar activa. `current`: la que ya tenía el registro, que se conserva aunque esté archivada. */
export const assertCategory = async (categories: CategoryRepository, userId: number, id: number | null, current: number | null = null): Promise<void> => {
  if (id === null || id === current) return;
  if (!(await categories.list(userId)).some((c) => c.id === id)) throw new DomainError('CATEGORIA_NO_DISPONIBLE', 'categoria');
};
