import type { DailyBudget } from '@/app/features/budget/domain/daily-budget';
import type { WindowReason } from '@/app/features/budget/domain/budget-window';
import { endOfMonth, startOfMonth } from '@/app/shared/domain/calendar';
import type { LedgerRepository, SavingsRepository } from '@/app/features/budget/domain/repositories';
import type { Db } from '@/app/shared/data/sqlite/open-database';

interface SnapshotRow {
  local_date: string;
  budget_cents: number;
  free_cents: number;
  shortfall_cents: number;
  available_cents: number;
  pending_savings_cents: number;
  pending_fixed_cents: number;
  cushion_cents: number;
  days_to_cover: number;
  window_end: string;
  window_reason: WindowReason;
}

const total = async (db: Db, sql: string, ...params: (string | number)[]): Promise<number> =>
  (await db.getFirstAsync<{ total: number | null }>(sql, ...params))?.total ?? 0;

// Pagos fijos reservados: solo el exceso sobre lo reservado cuenta contra el límite del día.
// Una compra en cuotas cuenta por una cuota, la misma que calcula installmentCents.
const activity = (db: Db, userId: number, from: string, to: string) =>
  db.getAllAsync<{ date: string; spentCents: number }>(
    `SELECT m.local_date AS date,
            SUM(CASE WHEN m.type <> 'GASTO' THEN 0
                     WHEN m.fixed_occurrence_id IS NULL THEN m.amount_cents - (m.amount_cents / m.installments) * (m.installments - 1)
                     ELSE MAX(0, m.amount_cents - COALESCE(o.amount_cents, 0)) END) AS spentCents
     FROM movements m LEFT JOIN fixed_occurrences o ON o.id = m.fixed_occurrence_id
     WHERE m.user_id = ? AND m.local_date BETWEEN ? AND ? AND m.deleted_at IS NULL
     GROUP BY m.local_date ORDER BY m.local_date`,
    userId,
    from,
    to,
  );

export const sqliteLedgerRepository = (db: Db): LedgerRepository => ({
  netBetween: (userId, from, before) =>
    total(
      db,
      `SELECT SUM(amount) AS total FROM (
         SELECT CASE type WHEN 'INGRESO' THEN amount_cents ELSE -amount_cents END AS amount
         FROM movements WHERE user_id = ? AND deleted_at IS NULL AND card_id IS NULL AND local_date >= ? AND local_date < ?
         UNION ALL
         SELECT -amount_cents FROM card_payments WHERE user_id = ? AND local_date >= ? AND local_date < ?
         UNION ALL
         SELECT CASE direction WHEN 'DEBO' THEN amount_cents ELSE -amount_cents END
         FROM debts WHERE user_id = ? AND deleted_at IS NULL AND moves_cash = 1 AND created_on >= ? AND created_on < ?
         UNION ALL
         SELECT CASE d.direction WHEN 'DEBO' THEN -p.amount_cents ELSE p.amount_cents END
         FROM debt_payments p JOIN debts d ON d.id = p.debt_id
         WHERE p.user_id = ? AND d.deleted_at IS NULL AND p.local_date >= ? AND p.local_date < ?
       )`,
      ...[1, 2, 3, 4].flatMap(() => [userId, from, before]),
    ),

  incomeBetween: (userId, from, before) =>
    total(
      db,
      `SELECT SUM(amount_cents) AS total FROM movements
       WHERE user_id = ? AND type = 'INGRESO' AND deleted_at IS NULL AND local_date >= ? AND local_date < ?`,
      userId,
      from,
      before,
    ),

  async spentOn(userId, date) {
    return (await activity(db, userId, date, date))[0]?.spentCents ?? 0;
  },

  activityBetween: (userId, from, to) => activity(db, userId, from, to),

  snapshotBudgetsBetween: (userId, from, to) =>
    db.getAllAsync<{ date: string; budgetCents: number }>(
      `SELECT local_date AS date, budget_cents AS budgetCents FROM daily_budget_snapshots
       WHERE user_id = ? AND local_date BETWEEN ? AND ?`,
      userId,
      from,
      to,
    ),

  async getSnapshot(userId, date) {
    const r = await db.getFirstAsync<SnapshotRow>(
      'SELECT * FROM daily_budget_snapshots WHERE user_id = ? AND local_date = ?',
      userId,
      date,
    );
    if (!r) return null;
    const budget: DailyBudget = {
      date: r.local_date,
      budgetCents: r.budget_cents,
      freeCents: r.free_cents,
      shortfallCents: r.shortfall_cents,
      availableCents: r.available_cents,
      pendingSavingsCents: r.pending_savings_cents,
      pendingFixedCents: r.pending_fixed_cents,
      cushionCents: r.cushion_cents,
      daysToCover: r.days_to_cover,
      windowEnd: r.window_end,
      windowReason: r.window_reason,
    };
    return budget;
  },

  // INSERT OR IGNORE: si dos cálculos coinciden, gana el primero y el día queda fijo.
  async saveSnapshot(userId, b, computedAt) {
    await db.runAsync(
      `INSERT OR IGNORE INTO daily_budget_snapshots (user_id, local_date, budget_cents, free_cents, shortfall_cents,
         available_cents, pending_savings_cents, pending_fixed_cents, cushion_cents, days_to_cover, window_end,
         window_reason, computed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      userId,
      b.date,
      b.budgetCents,
      b.freeCents,
      b.shortfallCents,
      b.availableCents,
      b.pendingSavingsCents,
      b.pendingFixedCents,
      b.cushionCents,
      b.daysToCover,
      b.windowEnd,
      b.windowReason,
      computedAt,
    );
  },

  async discardFutureSnapshots(userId, from, now) {
    await db.runAsync('DELETE FROM daily_budget_snapshots WHERE user_id = ? AND local_date >= ? AND computed_at > ?', userId, from, now);
  },

  async deleteSnapshot(userId, date) {
    await db.runAsync('DELETE FROM daily_budget_snapshots WHERE user_id = ? AND local_date = ?', userId, date);
  },
});

export const sqliteSavingsRepository = (db: Db): SavingsRepository => ({
  async add(userId, date, amountCents, goalId, requestId) {
    await db.runAsync(
      'INSERT INTO savings_entries (user_id, local_date, amount_cents, goal_id, created_at, request_id) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      userId,
      date,
      amountCents,
      goalId,
      Date.now(),
      requestId ?? null,
    );
  },

  totalBefore: (userId, before) =>
    total(db, 'SELECT SUM(amount_cents) AS total FROM savings_entries WHERE user_id = ? AND local_date < ?', userId, before),

  generalTotal: (userId) => total(db, 'SELECT SUM(amount_cents) AS total FROM savings_entries WHERE user_id = ? AND goal_id IS NULL', userId),

  monthlyBefore: (userId, month, before) =>
    total(
      db,
      `SELECT SUM(amount_cents) AS total FROM savings_entries
       WHERE user_id = ? AND goal_id IS NULL AND local_date BETWEEN ? AND ? AND local_date < ?`,
      userId,
      startOfMonth(month),
      endOfMonth(month),
      before,
    ),

  goalEntries: (userId) =>
    db.getAllAsync<{ goalId: number; date: string; amountCents: number }>(
      `SELECT goal_id AS goalId, local_date AS date, amount_cents AS amountCents FROM savings_entries
       WHERE user_id = ? AND goal_id IS NOT NULL ORDER BY goal_id, local_date, id`,
      userId,
    ),
});
