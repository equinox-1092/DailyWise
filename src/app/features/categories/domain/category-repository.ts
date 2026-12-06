import type { Category, CategoryDraft } from './category';

/** Todo método recibe `userId`: un usuario nunca lee datos de otro. */
export interface CategoryRepository {
  list(userId: number, includeArchived?: boolean): Promise<Category[]>;
  create(userId: number, draft: CategoryDraft): Promise<Category>;
  update(userId: number, id: number, draft: CategoryDraft): Promise<void>;
  setArchived(userId: number, id: number, archived: boolean): Promise<void>;
}
