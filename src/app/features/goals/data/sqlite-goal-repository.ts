import type { Goal } from '@/app/features/goals/domain/goal';
import type { GoalRepository } from '@/app/features/goals/domain/goal-repository';
import type { Db } from '@/app/shared/data/sqlite/open-database';

export const sqliteGoalRepository = (db: Db): GoalRepository => ({
  list: (userId) =>
    db.getAllAsync<Goal>(
      `SELECT g.id, g.name, g.target_cents AS targetCents, g.created_on AS createdOn, g.deadline,
              COALESCE((SELECT SUM(s.amount_cents) FROM savings_entries s WHERE s.user_id = g.user_id AND s.goal_id = g.id), 0) AS savedCents
       FROM goals g WHERE g.user_id = ? AND g.archived_at IS NULL ORDER BY g.id`,
      userId,
    ),

  async create(userId, draft, createdOn) {
    const r = await db.runAsync(
      'INSERT INTO goals (user_id, name, target_cents, created_on, deadline) VALUES (?, ?, ?, ?, ?)',
      userId,
      draft.name,
      draft.targetCents,
      createdOn,
      draft.deadline ?? null,
    );
    return { id: r.lastInsertRowId, ...draft, createdOn, savedCents: 0, deadline: draft.deadline ?? null };
  },

  async update(userId, id, draft) {
    await db.runAsync(
      'UPDATE goals SET name = ?, target_cents = ?, deadline = ? WHERE id = ? AND user_id = ?',
      draft.name,
      draft.targetCents,
      draft.deadline ?? null,
      id,
      userId,
    );
  },

  async setArchived(userId, id, archivedAt) {
    await db.runAsync('UPDATE goals SET archived_at = ? WHERE id = ? AND user_id = ?', archivedAt, id, userId);
  },
});
