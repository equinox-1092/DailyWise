import type { MonthClosure, StreakRepository } from '@/app/features/streaks/domain/streak-repository';
import type { MonthOutcome } from '@/app/features/streaks/domain/monthly-streak';
import type { Db } from '@/app/shared/data/sqlite/open-database';

interface ClosureRow {
  month: string;
  daily_streak_end: number;
  daily_best_end: number;
  savings_outcome: MonthOutcome | null;
  monthly_streak_end: number;
  monthly_best_end: number;
}

const toClosure = (r: ClosureRow): MonthClosure => ({
  month: r.month,
  dailyStreakEnd: r.daily_streak_end,
  dailyBestEnd: r.daily_best_end,
  savingsOutcome: r.savings_outcome,
  monthlyStreakEnd: r.monthly_streak_end,
  monthlyBestEnd: r.monthly_best_end,
});

export const sqliteStreakRepository = (db: Db): StreakRepository => ({
  async confirmationsBetween(userId, from, to) {
    const rows = await db.getAllAsync<{ local_date: string }>(
      'SELECT local_date FROM day_confirmations WHERE user_id = ? AND local_date BETWEEN ? AND ?',
      userId,
      from,
      to,
    );
    return rows.map((r) => r.local_date);
  },

  async confirmNoSpend(userId, date, at) {
    await db.runAsync('INSERT OR IGNORE INTO day_confirmations (user_id, local_date, created_at) VALUES (?, ?, ?)', userId, date, at);
  },

  async removeConfirmation(userId, date) {
    await db.runAsync('DELETE FROM day_confirmations WHERE user_id = ? AND local_date = ?', userId, date);
  },

  async lastClosure(userId) {
    const row = await db.getFirstAsync<ClosureRow>('SELECT * FROM month_closures WHERE user_id = ? ORDER BY month DESC LIMIT 1', userId);
    return row ? toClosure(row) : null;
  },

  async closureOf(userId, month) {
    const row = await db.getFirstAsync<ClosureRow>('SELECT * FROM month_closures WHERE user_id = ? AND month = ?', userId, month);
    return row ? toClosure(row) : null;
  },

  async discardFutureClosures(userId, currentMonth, now) {
    await db.runAsync('DELETE FROM month_closures WHERE user_id = ? AND (month >= ? OR closed_at > ?)', userId, currentMonth, now);
  },

  async hasFutureClosures(userId, currentMonth, now) {
    return (await db.getFirstAsync('SELECT 1 AS one FROM month_closures WHERE user_id = ? AND (month >= ? OR closed_at > ?) LIMIT 1', userId, currentMonth, now)) !== null;
  },

  async lastSeen(userId) {
    const row = await db.getFirstAsync<{ last_seen_date: string | null; trusted_date: string | null }>('SELECT last_seen_date, trusted_date FROM user_settings WHERE user_id = ?', userId);
    return { seen: row?.last_seen_date ?? null, trusted: row?.trusted_date ?? null };
  },

  async markSeen(userId, date, trusted) {
    await db.runAsync('UPDATE user_settings SET last_seen_date = ?, trusted_date = ? WHERE user_id = ?', date, trusted, userId);
  },

  // INSERT OR IGNORE: si dos cierres coinciden, gana el primero y el mes queda fijo.
  async saveClosure(userId, c, at) {
    await db.runAsync(
      `INSERT OR IGNORE INTO month_closures (user_id, month, daily_streak_end, daily_best_end, savings_outcome,
         monthly_streak_end, monthly_best_end, closed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      userId,
      c.month,
      c.dailyStreakEnd,
      c.dailyBestEnd,
      c.savingsOutcome,
      c.monthlyStreakEnd,
      c.monthlyBestEnd,
      at,
    );
  },
});
