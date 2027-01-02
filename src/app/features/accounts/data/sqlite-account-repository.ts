import type { Account, Transfer } from '@/app/features/accounts/domain/account';
import type { AccountRepository } from '@/app/features/accounts/domain/account-repository';
import type { Db } from '@/app/shared/data/sqlite/open-database';

export const sqliteAccountRepository = (db: Db): AccountRepository => ({
  async list(userId) {
    const rows = await db.getAllAsync<Omit<Account, 'archived'> & { archived: number }>('SELECT id, name, kind, created_on AS createdOn, archived FROM accounts WHERE user_id = ? ORDER BY id', userId);
    return rows.map((r) => ({ ...r, archived: r.archived === 1 }));
  },

  async add(userId, name, kind, createdOn) {
    return (await db.runAsync('INSERT INTO accounts (user_id, name, kind, created_on) VALUES (?, ?, ?, ?)', userId, name, kind, createdOn)).lastInsertRowId;
  },

  async update(userId, id, name, kind) {
    await db.runAsync('UPDATE accounts SET name = ?, kind = ? WHERE id = ? AND user_id = ?', name, kind, id, userId);
  },

  async setArchived(userId, id, archived) {
    await db.runAsync('UPDATE accounts SET archived = ? WHERE id = ? AND user_id = ?', archived ? 1 : 0, id, userId);
  },

  // Las mismas operaciones que suma `netBetween` en el saldo, separadas por cuenta.
  async balances(userId, from) {
    const rows = await db.getAllAsync<{ id: number; cents: number }>(
      `SELECT account AS id, SUM(amount) AS cents FROM (
         SELECT account_id AS account, CASE type WHEN 'INGRESO' THEN amount_cents ELSE -amount_cents END AS amount
         FROM movements WHERE user_id = ?1 AND account_id IS NOT NULL AND deleted_at IS NULL AND card_id IS NULL AND local_date >= ?2
         UNION ALL
         SELECT account_id, -amount_cents FROM card_payments WHERE user_id = ?1 AND account_id IS NOT NULL AND local_date >= ?2
         UNION ALL
         SELECT account_id, CASE direction WHEN 'DEBO' THEN amount_cents ELSE -amount_cents END
         FROM debts WHERE user_id = ?1 AND account_id IS NOT NULL AND deleted_at IS NULL AND moves_cash = 1 AND created_on >= ?2
         UNION ALL
         SELECT p.account_id, CASE d.direction WHEN 'DEBO' THEN -p.amount_cents ELSE p.amount_cents END
         FROM debt_payments p JOIN debts d ON d.id = p.debt_id
         WHERE p.user_id = ?1 AND p.account_id IS NOT NULL AND d.deleted_at IS NULL AND p.local_date >= ?2
         UNION ALL
         SELECT to_account_id, amount_cents FROM transfers WHERE user_id = ?1 AND to_account_id IS NOT NULL
         UNION ALL
         SELECT from_account_id, -amount_cents FROM transfers WHERE user_id = ?1 AND from_account_id IS NOT NULL
       ) GROUP BY account`,
      userId,
      from,
    );
    return new Map(rows.map((r) => [r.id, r.cents]));
  },

  transfers: (userId, limit) =>
    db.getAllAsync<Transfer>(
      'SELECT id, from_account_id AS fromId, to_account_id AS toId, amount_cents AS amountCents, local_date AS date FROM transfers WHERE user_id = ? ORDER BY local_date DESC, id DESC LIMIT ?',
      userId,
      limit,
    ),

  async addTransfer(userId, t, createdAt, requestId) {
    await db.runAsync(
      'INSERT INTO transfers (user_id, from_account_id, to_account_id, amount_cents, local_date, created_at, request_id) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      userId,
      t.fromId,
      t.toId,
      t.amountCents,
      t.date,
      createdAt,
      requestId ?? null,
    );
  },

  async removeTransfer(userId, id) {
    await db.runAsync('DELETE FROM transfers WHERE id = ? AND user_id = ?', id, userId);
  },
});
