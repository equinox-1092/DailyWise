import type { Category } from '@/app/features/categories/domain/category';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import type { Db } from '@/app/shared/data/sqlite/open-database';

interface CategoryRow {
  id: number;
  name: string;
  icon: string;
  monthly_budget_cents: number;
  sort_order: number;
  archived: number;
}

const toCategory = (r: CategoryRow): Category => ({
  id: r.id,
  name: r.name,
  icon: r.icon,
  monthlyBudgetCents: r.monthly_budget_cents,
  sortOrder: r.sort_order,
  archived: r.archived === 1,
});

export const sqliteCategoryRepository = (db: Db): CategoryRepository => ({
  async list(userId, includeArchived = false) {
    const rows = await db.getAllAsync<CategoryRow>(
      `SELECT * FROM categories WHERE user_id = ? ${includeArchived ? '' : 'AND archived = 0'}
       ORDER BY sort_order, id`,
      userId,
    );
    return rows.map(toCategory);
  },

  async create(userId, d) {
    const order = await db.getFirstAsync<{ next: number }>(
      'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM categories WHERE user_id = ?',
      userId,
    );
    const sortOrder = order?.next ?? 1;
    const r = await db.runAsync(
      'INSERT INTO categories (user_id, name, icon, monthly_budget_cents, sort_order) VALUES (?, ?, ?, ?, ?)',
      userId,
      d.name,
      d.icon,
      d.monthlyBudgetCents,
      sortOrder,
    );
    return { ...d, id: r.lastInsertRowId, sortOrder, archived: false };
  },

  async update(userId, id, d) {
    await db.runAsync(
      'UPDATE categories SET name = ?, icon = ?, monthly_budget_cents = ? WHERE id = ? AND user_id = ?',
      d.name,
      d.icon,
      d.monthlyBudgetCents,
      id,
      userId,
    );
  },

  async setArchived(userId, id, archived) {
    await db.runAsync('UPDATE categories SET archived = ? WHERE id = ? AND user_id = ?', archived ? 1 : 0, id, userId);
  },
});
