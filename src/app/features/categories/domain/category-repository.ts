import type { Category, CategoryDraft } from './category';

/** Todo método recibe `userId`: un usuario nunca lee datos de otro. */
export interface CategoryRepository {
  list(userId: number, includeArchived?: boolean): Promise<Category[]>;
  create(userId: number, draft: CategoryDraft): Promise<Category>;
  update(userId: number, id: number, draft: CategoryDraft): Promise<void>;
  setArchived(userId: number, id: number, archived: boolean): Promise<void>;
  /** Si algún movimiento (también los borrados que aún se pueden deshacer) o pago fijo la usa. */
  inUse(userId: number, id: number): Promise<boolean>;
  /** Pasa a `to` todo lo que la usaba y la borra. */
  remove(userId: number, id: number, to: number | null): Promise<void>;
}
