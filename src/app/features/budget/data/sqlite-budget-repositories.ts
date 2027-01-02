import type { WindowReason } from '@/app/features/budget/domain/budget-window';
import type { SavingsEntry } from '@/app/features/budget/domain/savings-history';
import { endOfMonth, startOfMonth } from '@/app/shared/domain/calendar';
import type { LedgerRepository, SavingsRepository, StoredBudget } from '@/app/features/budget/domain/repositories';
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
  salary_cents: number;
  cap_cents: number | null;
  stale: number;
}

const total = async (db: Db, sql: string, ...params: (string | number)[]): Promise<number> =>
  (await db.getFirstAsync<{ total: number | null }>(sql, ...params))?.total ?? 0;

// Pagos fijos reservados: solo el exceso sobre lo reservado cuenta contra el límite del día.
// Una compra en cuotas cuenta por una cuota, la misma que calcula installmentCents.
const activity = (db: Db, userId: number, from: string, to: string) =>
  db.getAllAsync<{ date: string; spentCents: number; firstAt: number }>(
    `SELECT m.local_date AS date,
            SUM(CASE WHEN m.type <> 'GASTO' THEN 0
                     WHEN m.fixed_occurrence_id IS NULL THEN m.amount_cents - (m.amount_cents / m.installments) * (m.installments - 1)
                     ELSE MAX(0, m.amount_cents - COALESCE(o.amount_cents, 0)) END) AS spentCents,
            MIN(m.created_at) AS firstAt
     FROM movements m LEFT JOIN fixed_occurrences o ON o.id = m.fixed_occurrence_id
     WHERE m.user_id = ? AND m.local_date BETWEEN ? AND ? AND m.deleted_at IS NULL
     GROUP BY m.local_date ORDER BY m.local_date`,
    userId,
    from,
    to,
  );

// Lo del día más lo que sobraba: gastar el sobrante no es pasarse. Igual que surplusCents.
const DAY_LIMIT = 'CASE WHEN free_cents > 0 AND budget_cents < free_cents / days_to_cover THEN free_cents - budget_cents * (days_to_cover - 1) ELSE budget_cents END';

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

  async incomeByDay(userId, from, to) {
    const rows = await db.getAllAsync<{ date: string; cents: number; marked: number; total: number }>(
      `SELECT local_date AS date, SUM(CASE WHEN is_salary = 0 THEN 0 ELSE amount_cents END) AS cents, MAX(COALESCE(is_salary, 0)) AS marked, SUM(amount_cents) AS total
       FROM movements WHERE user_id = ? AND type = 'INGRESO' AND deleted_at IS NULL AND local_date BETWEEN ? AND ?
       GROUP BY local_date ORDER BY local_date`,
      userId,
      from,
      to,
    );
    return rows.map((r) => ({ date: r.date, cents: r.cents, isSalary: r.marked === 1, totalCents: r.total }));
  },

  async spentOn(userId, date) {
    return (await activity(db, userId, date, date))[0]?.spentCents ?? 0;
  },

  activityBetween: (userId, from, to) => activity(db, userId, from, to),

  async lockOverspent(userId, date) {
    const spent = (await activity(db, userId, date, date))[0]?.spentCents ?? 0;
    await db.runAsync(`UPDATE daily_budget_snapshots SET cap_cents = MIN(${DAY_LIMIT}, COALESCE(cap_cents, ${DAY_LIMIT})) WHERE user_id = ? AND local_date = ? AND ${DAY_LIMIT} < ?`, userId, date, spent);
  },

  cashSpentOn: (userId, date) =>
    total(
      db,
      `SELECT SUM(CASE WHEN m.fixed_occurrence_id IS NOT NULL THEN MAX(0, m.amount_cents - COALESCE(o.amount_cents, 0))
                       WHEN m.card_id IS NULL THEN m.amount_cents ELSE 0 END) AS total
       FROM movements m LEFT JOIN fixed_occurrences o ON o.id = m.fixed_occurrence_id
       WHERE m.user_id = ? AND m.type = 'GASTO' AND m.deleted_at IS NULL AND m.local_date = ?`,
      userId,
      date,
    ),

  snapshotBudgetsBetween: (userId, from, to) =>
    db.getAllAsync<{ date: string; budgetCents: number; salaryCents: number }>(
      `SELECT local_date AS date, MIN(${DAY_LIMIT}, COALESCE(cap_cents, ${DAY_LIMIT})) AS budgetCents, salary_cents AS salaryCents FROM daily_budget_snapshots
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
    const budget: StoredBudget = {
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
      salaryCents: r.salary_cents,
      period: null, // solo hace falta al calcularlo: `budget_cents` ya lleva el tope
      capCents: r.cap_cents,
      stale: r.stale === 1,
    };
    return budget;
  },

  // INSERT OR IGNORE: si dos cálculos coinciden, gana el primero y el día queda fijo.
  async saveSnapshot(userId, b, computedAt, replace) {
    await db.runAsync(
      `INSERT OR ${replace ? 'REPLACE' : 'IGNORE'} INTO daily_budget_snapshots (user_id, local_date, budget_cents, free_cents, shortfall_cents,
         available_cents, pending_savings_cents, pending_fixed_cents, cushion_cents, days_to_cover, window_end,
         window_reason, computed_at, salary_cents, cap_cents)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      b.salaryCents,
      b.capCents,
    );
  },

  async reopenSnapshot(userId, date) {
    await db.runAsync(
      `UPDATE daily_budget_snapshots SET stale = 1, cap_cents = MIN(${DAY_LIMIT}, COALESCE(cap_cents, ${DAY_LIMIT})) WHERE user_id = ? AND local_date = ?`,
      userId,
      date,
    );
  },

  async hasFutureSnapshots(userId, from, now) {
    return (await db.getFirstAsync('SELECT 1 AS one FROM daily_budget_snapshots WHERE user_id = ? AND local_date >= ? AND computed_at > ? LIMIT 1', userId, from, now)) !== null;
  },

  async discardFutureSnapshots(userId, from, now) {
    await db.runAsync('DELETE FROM daily_budget_snapshots WHERE user_id = ? AND local_date >= ? AND computed_at > ?', userId, from, now);
  },

  async deleteSnapshot(userId, date) {
    await db.runAsync('DELETE FROM daily_budget_snapshots WHERE user_id = ? AND local_date = ?', userId, date);
  },
});

export const sqliteSavingsRepository = (db: Db): SavingsRepository => ({
  async add(userId, date, amountCents, goalId, requestId, from) {
    const { changes } = await db.runAsync(
      'INSERT INTO savings_entries (user_id, local_date, amount_cents, goal_id, created_at, request_id, auto, income_id, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      userId,
      date,
      amountCents,
      goalId,
      Date.now(),
      requestId ?? null,
      from?.auto ? 1 : 0,
      from?.incomeId ?? null,
      from?.accountId ?? null,
    );
    return changes > 0;
  },

  takenFrom: (userId, incomeId) =>
    db.getAllAsync<{ id: number; date: string; amountCents: number }>('SELECT id, local_date AS date, amount_cents AS amountCents FROM savings_entries WHERE user_id = ? AND income_id = ?', userId, incomeId),

  async resize(userId, id, cents) {
    if (cents === 0) await db.runAsync('DELETE FROM savings_entries WHERE id = ? AND user_id = ?', id, userId);
    else await db.runAsync('UPDATE savings_entries SET amount_cents = ? WHERE id = ? AND user_id = ?', cents, id, userId);
  },

  totalBefore: (userId, before) =>
    total(db, 'SELECT SUM(amount_cents) AS total FROM savings_entries WHERE user_id = ? AND local_date < ?', userId, before),

  generalTotal: (userId) => total(db, 'SELECT SUM(amount_cents) AS total FROM savings_entries WHERE user_id = ? AND goal_id IS NULL', userId),

  async monthMoves(userId, month, before) {
    const row = await db.getFirstAsync<{ i: number | null; o: number | null; p: number | null }>(
      `SELECT SUM(CASE WHEN local_date >= ?2 AND amount_cents > 0 THEN amount_cents END) AS i,
              SUM(CASE WHEN local_date >= ?2 AND amount_cents < 0 THEN -amount_cents END) AS o,
              SUM(CASE WHEN local_date < ?2 THEN amount_cents END) AS p
       FROM savings_entries WHERE user_id = ?1 AND goal_id IS NULL AND local_date <= ?3 AND local_date < ?4`,
      userId,
      startOfMonth(month),
      endOfMonth(month),
      before,
    );
    return { inCents: row?.i ?? 0, outCents: row?.o ?? 0, previousCents: row?.p ?? 0 };
  },

  movesByMonth: (userId, from, before) =>
    db.getAllAsync<{ month: string; inCents: number; outCents: number }>(
      `SELECT substr(local_date, 1, 7) AS month, SUM(MAX(amount_cents, 0)) AS inCents, SUM(MAX(-amount_cents, 0)) AS outCents
       FROM savings_entries WHERE user_id = ? AND goal_id IS NULL AND local_date >= ? AND local_date < ? GROUP BY 1`,
      userId,
      from,
      before,
    ),

  generalBefore: (userId, before) => total(db, 'SELECT SUM(amount_cents) AS total FROM savings_entries WHERE user_id = ? AND goal_id IS NULL AND local_date < ?', userId, before),

  async lastMark(userId, month) {
    const r = await db.getFirstAsync<{ month: string; amount_cents: number; advance_cents: number; waived_cents: number; counted_cents: number; last_target_cents: number | null }>(
      'SELECT * FROM savings_carry WHERE user_id = ? AND month <= ? ORDER BY month DESC LIMIT 1',
      userId,
      month,
    );
    return r && { month: r.month, carriedCents: r.amount_cents, advanceCents: r.advance_cents, waivedCents: r.waived_cents, countedCents: r.counted_cents, lastTargetCents: r.last_target_cents };
  },

  async hasMarkAfter(userId, month) {
    return (await db.getFirstAsync('SELECT 1 AS one FROM savings_carry WHERE user_id = ? AND month > ? LIMIT 1', userId, month)) !== null;
  },

  async saveMark(userId, m) {
    await db.runAsync(
      'INSERT OR REPLACE INTO savings_carry (user_id, month, amount_cents, advance_cents, waived_cents, counted_cents, last_target_cents) VALUES (?, ?, ?, ?, ?, ?, ?)',
      userId,
      m.month,
      m.carriedCents,
      m.advanceCents,
      m.waivedCents,
      m.countedCents,
      m.lastTargetCents,
    );
  },

  async removeMark(userId, month) {
    await db.runAsync('DELETE FROM savings_carry WHERE user_id = ? AND month = ?', userId, month);
  },

  async removeByRequest(userId, requestId) {
    const row = await db.getFirstAsync<{ id: number; date: string; cents: number }>('SELECT id, local_date AS date, amount_cents AS cents FROM savings_entries WHERE user_id = ? AND request_id = ?', userId, requestId);
    if (!row) return null;
    await db.runAsync('DELETE FROM savings_entries WHERE id = ? AND user_id = ?', row.id, userId);
    return { date: row.date, cents: row.cents };
  },

  goalEntries: (userId) =>
    db.getAllAsync<{ goalId: number; date: string; amountCents: number }>(
      `SELECT goal_id AS goalId, local_date AS date, amount_cents AS amountCents FROM savings_entries
       WHERE user_id = ? AND goal_id IS NOT NULL ORDER BY goal_id, local_date, id`,
      userId,
    ),

  entries: async (userId) =>
    (await db.getAllAsync<Omit<SavingsEntry, 'auto'> & { auto: number }>(
      `SELECT s.id, s.local_date AS date, s.amount_cents AS amountCents, s.goal_id AS goalId, g.name AS goalName, s.auto, s.account_id AS accountId
       FROM savings_entries s LEFT JOIN goals g ON g.id = s.goal_id AND g.user_id = s.user_id
       WHERE s.user_id = ? ORDER BY s.local_date, s.id`,
      userId,
    )).map((e) => ({ ...e, auto: e.auto === 1 })),
});
