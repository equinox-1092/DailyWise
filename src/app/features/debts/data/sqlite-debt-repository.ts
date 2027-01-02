import type { Debt } from '@/app/features/debts/domain/debt';
import type { DebtRepository } from '@/app/features/debts/domain/debt-repository';
import type { Payment } from '@/app/shared/domain/due';
import type { Db } from '@/app/shared/data/sqlite/open-database';

export const sqliteDebtRepository = (db: Db): DebtRepository => ({
  async list(userId) {
    const rows = await db.getAllAsync<Omit<Debt, 'movesCash'> & { movesCash: number }>(
      `SELECT id, direction, person, amount_cents AS amountCents, due_date AS dueDate, moves_cash AS movesCash, account_id AS accountId, created_on AS createdOn, closed_on AS closedOn
       FROM debts WHERE user_id = ? AND deleted_at IS NULL ORDER BY id DESC`,
      userId,
    );
    return rows.map((r) => ({ ...r, movesCash: r.movesCash === 1 }));
  },

  async add(userId, d, createdOn, requestId) {
    const r = await db.runAsync(
      'INSERT INTO debts (user_id, direction, person, amount_cents, due_date, moves_cash, created_on, request_id, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      userId, d.direction, d.person, d.amountCents, d.dueDate, d.movesCash ? 1 : 0, createdOn, requestId ?? null, d.accountId ?? null,
    );
    return r.lastInsertRowId;
  },

  async update(userId, id, d) {
    await db.runAsync(
      'UPDATE debts SET direction = ?, person = ?, amount_cents = ?, due_date = ?, moves_cash = ?, account_id = ? WHERE id = ? AND user_id = ?',
      d.direction, d.person, d.amountCents, d.dueDate, d.movesCash ? 1 : 0, d.accountId ?? null, id, userId,
    );
  },

  async setClosed(userId, id, closedOn) {
    await db.runAsync('UPDATE debts SET closed_on = ? WHERE id = ? AND user_id = ?', closedOn, id, userId);
  },

  async setDeleted(userId, id, deletedAt) {
    await db.runAsync('UPDATE debts SET deleted_at = ? WHERE id = ? AND user_id = ?', deletedAt, id, userId);
  },

  async purgeDeletedBefore(timestamp) {
    await db.runAsync('DELETE FROM debts WHERE deleted_at IS NOT NULL AND deleted_at < ?', timestamp);
  },

  paymentsBefore: (userId, before) =>
    db.getAllAsync<Payment & { debtId: number }>(
      `SELECT id, debt_id AS debtId, local_date AS date, amount_cents AS amountCents
       FROM debt_payments WHERE user_id = ? AND local_date < ? ORDER BY local_date DESC, id DESC`,
      userId,
      before,
    ),

  async paymentOf(userId, requestId) {
    return (await db.getFirstAsync<{ id: number }>('SELECT id FROM debt_payments WHERE user_id = ? AND request_id = ?', userId, requestId))?.id ?? null;
  },

  async addPayment(userId, debtId, date, amountCents, createdAt, requestId, accountId) {
    const r = await db.runAsync(
      'INSERT INTO debt_payments (user_id, debt_id, local_date, amount_cents, created_at, request_id, account_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      userId, debtId, date, amountCents, createdAt, requestId ?? null, accountId ?? null,
    );
    return r.lastInsertRowId;
  },

  async removePayment(userId, id) {
    await db.runAsync('DELETE FROM debt_payments WHERE id = ? AND user_id = ?', id, userId);
  },
});
