import type { CardRepository } from '@/app/features/cards/domain/card-repository';
import type { CardPurchase } from '@/app/features/cards/domain/credit-card';
import type { Payment } from '@/app/shared/domain/due';
import type { Db } from '@/app/shared/data/sqlite/open-database';

interface CardRow {
  id: number;
  name: string;
  closingDay: number;
  dueDay: number;
  openingCents: number;
  createdOn: string;
  archived: number;
}

export const sqliteCardRepository = (db: Db): CardRepository => ({
  async list(userId) {
    const rows = await db.getAllAsync<CardRow>(
      `SELECT id, name, closing_day AS closingDay, due_day AS dueDay, opening_cents AS openingCents, created_on AS createdOn, archived
       FROM credit_cards WHERE user_id = ? ORDER BY id`,
      userId,
    );
    return rows.map((r) => ({ ...r, archived: r.archived === 1 }));
  },

  async add(userId, d, createdOn) {
    await db.runAsync(
      'INSERT INTO credit_cards (user_id, name, closing_day, due_day, opening_cents, created_on) VALUES (?, ?, ?, ?, ?, ?)',
      userId, d.name, d.closingDay, d.dueDay, d.openingCents, createdOn,
    );
  },

  async update(userId, id, d) {
    await db.runAsync(
      'UPDATE credit_cards SET name = ?, closing_day = ?, due_day = ?, opening_cents = ? WHERE id = ? AND user_id = ?',
      d.name, d.closingDay, d.dueDay, d.openingCents, id, userId,
    );
  },

  async setArchived(userId, id, archived) {
    await db.runAsync('UPDATE credit_cards SET archived = ? WHERE id = ? AND user_id = ?', archived ? 1 : 0, id, userId);
  },

  purchasesBefore: (userId, before, without) =>
    db.getAllAsync<CardPurchase>(
      `SELECT card_id AS cardId, local_date AS date, amount_cents AS amountCents, installments
       FROM movements WHERE user_id = ? AND card_id IS NOT NULL AND deleted_at IS NULL AND local_date < ? AND (local_date <> ? OR fixed_occurrence_id IS NOT NULL)`,
      userId,
      before,
      without ?? '',
    ),

  paymentsBefore: (userId, before) =>
    db.getAllAsync<Payment & { cardId: number }>(
      `SELECT id, card_id AS cardId, local_date AS date, amount_cents AS amountCents
       FROM card_payments WHERE user_id = ? AND local_date < ? ORDER BY local_date DESC, id DESC`,
      userId,
      before,
    ),

  async paymentOf(userId, requestId) {
    return (await db.getFirstAsync<{ id: number }>('SELECT id FROM card_payments WHERE user_id = ? AND request_id = ?', userId, requestId))?.id ?? null;
  },

  async addPayment(userId, cardId, date, amountCents, createdAt, requestId, accountId) {
    const r = await db.runAsync(
      'INSERT INTO card_payments (user_id, card_id, local_date, amount_cents, created_at, request_id, account_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      userId, cardId, date, amountCents, createdAt, requestId ?? null, accountId ?? null,
    );
    return r.lastInsertRowId;
  },

  async removePayment(userId, id) {
    await db.runAsync('DELETE FROM card_payments WHERE id = ? AND user_id = ?', id, userId);
  },
});
