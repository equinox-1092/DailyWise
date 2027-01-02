import { endOfMonth, startOfMonth } from '@/app/shared/domain/calendar';
import type { Movement, MovementDraft, MovementType, Necessity, PaymentMethod } from '@/app/features/movements/domain/movement';
import type { MovementRepository } from '@/app/features/movements/domain/movement-repository';
import { FOLDED } from '@/app/features/movements/domain/movement-search';
import type { Db } from '@/app/shared/data/sqlite/open-database';

interface MovementRow {
  id: number;
  user_id: number;
  type: MovementType;
  amount_cents: number;
  local_date: string;
  category_id: number | null;
  description: string;
  place: string;
  place_lat: number | null;
  place_lng: number | null;
  payment_method: PaymentMethod;
  necessity: Necessity | null;
  notes: string;
  fixed_occurrence_id: number | null;
  card_id: number | null;
  account_id: number | null;
  installments: number;
  receipt: string | null;
  is_salary: number | null;
  created_at: number;
}

const COLUMNS =
  'id, user_id, type, amount_cents, local_date, category_id, description, payment_method, necessity, notes, fixed_occurrence_id, card_id, installments, receipt, is_salary, place, place_lat, place_lng, account_id, created_at';

/** Igual que `foldText`: sin tildes y en minúsculas. */
const folded = (column: string) =>
  `lower(${FOLDED.reduce((sql, [from, to]) => `replace(replace(${sql}, '${from}', '${to}'), '${from.toUpperCase()}', '${to}')`, column)})`;

const toMovement = (r: MovementRow): Movement => ({
  id: r.id,
  userId: r.user_id,
  type: r.type,
  amountCents: r.amount_cents,
  date: r.local_date,
  categoryId: r.category_id,
  description: r.description,
  place: r.place,
  placeAt: r.place_lat === null || r.place_lng === null ? null : { lat: r.place_lat, lng: r.place_lng },
  paymentMethod: r.payment_method,
  necessity: r.necessity,
  notes: r.notes,
  fixedOccurrenceId: r.fixed_occurrence_id,
  cardId: r.card_id,
  accountId: r.account_id,
  installments: r.installments,
  receipt: r.receipt,
  isSalary: r.is_salary === null ? null : r.is_salary === 1,
  createdAt: r.created_at,
});

const draftParams = (d: MovementDraft) =>
  [d.type, d.amountCents, d.date, d.categoryId, d.description, d.paymentMethod, d.necessity, d.notes, d.cardId ?? null, d.installments ?? 1, d.receipt ?? null, d.isSalary == null ? null : Number(d.isSalary), d.place ?? '', d.placeAt?.lat ?? null, d.placeAt?.lng ?? null, d.accountId ?? null] as const;

/** El último gasto con ese nombre en `column`. Los de antes de tener lugar lo llevan en la descripción. */
const lastNamed = (column: 'place' | 'description') =>
  `SELECT * FROM (SELECT id, local_date FROM movements
     WHERE user_id = ? AND type = 'GASTO' AND deleted_at IS NULL AND fixed_occurrence_id IS NULL AND ${column} = n.value COLLATE NOCASE
     ORDER BY local_date DESC, id DESC LIMIT 1)`;

export const sqliteMovementRepository = (db: Db): MovementRepository => ({
  async add(userId, draft, createdAt, requestId) {
    const result = await db.runAsync(
      `INSERT INTO movements (user_id, type, amount_cents, local_date, category_id, description, payment_method,
         necessity, notes, card_id, installments, receipt, is_salary, place, place_lat, place_lng, account_id, fixed_occurrence_id, created_at, request_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      userId,
      ...draftParams(draft),
      draft.fixedOccurrenceId,
      createdAt,
      requestId ?? null,
    );
    if (result.changes === 0) {
      const saved = await db.getFirstAsync<MovementRow>(`SELECT ${COLUMNS} FROM movements WHERE user_id = ? AND request_id = ?`, userId, requestId ?? null);
      if (!saved) throw new Error('movimiento no guardado');
      return toMovement(saved);
    }
    return { ...draft, place: draft.place ?? '', placeAt: draft.placeAt ?? null, cardId: draft.cardId ?? null, accountId: draft.accountId ?? null, installments: draft.installments ?? 1, receipt: draft.receipt ?? null, isSalary: draft.isSalary ?? null, id: result.lastInsertRowId, userId, createdAt };
  },

  async update(userId, id, draft) {
    await db.runAsync(
      `UPDATE movements SET type = ?, amount_cents = ?, local_date = ?, category_id = ?, description = ?,
         payment_method = ?, necessity = ?, notes = ?, card_id = ?, installments = ?, receipt = ?, is_salary = ?, place = ?, place_lat = ?, place_lng = ?, account_id = ?
       WHERE id = ? AND user_id = ?`,
      ...draftParams(draft),
      id,
      userId,
    );
  },

  async findById(userId, id) {
    const row = await db.getFirstAsync<MovementRow>(
      `SELECT ${COLUMNS} FROM movements WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      id,
      userId,
    );
    return row ? toMovement(row) : null;
  },

  async softDelete(userId, id, deletedAt) {
    await db.runAsync('UPDATE movements SET deleted_at = ? WHERE id = ? AND user_id = ?', deletedAt, id, userId);
  },

  async restore(userId, id) {
    const r = await db.runAsync('UPDATE movements SET deleted_at = NULL WHERE id = ? AND user_id = ?', id, userId);
    return r.changes > 0;
  },

  async purgeDeletedBefore(timestamp) {
    await db.runAsync('DELETE FROM movements WHERE deleted_at IS NOT NULL AND deleted_at < ?', timestamp);
  },

  /** Paginación por keyset (fecha, id): costo constante aunque haya miles de filas. */
  async page(userId, { month, type, categoryId, search, after, limit }) {
    const params: (string | number)[] = [userId];
    let filters = '';
    if (month) {
      filters += ' AND local_date BETWEEN ? AND ?';
      params.push(startOfMonth(month), endOfMonth(month));
    }
    if (type) {
      filters += ' AND type = ?';
      params.push(type);
    }
    if (categoryId !== undefined) {
      filters += ' AND category_id = ?';
      params.push(categoryId);
    }
    if (search) {
      const { text, categoryIds, amount } = search;
      const matches = [`instr(${folded('description')}, ?) > 0`, `(place <> '' AND instr(${folded('place')}, ?) > 0)`, `(notes <> '' AND instr(${folded('notes')}, ?) > 0)`];
      params.push(text, text, text);
      if (categoryIds.length) {
        matches.push(`category_id IN (${categoryIds.map(() => '?').join(', ')})`);
        params.push(...categoryIds);
      }
      if (amount) {
        matches.push('amount_cents BETWEEN ? AND ?');
        params.push(...amount);
      }
      filters += ` AND (${matches.join(' OR ')})`;
    }
    if (after) {
      filters += ' AND (local_date < ? OR (local_date = ? AND id < ?))';
      params.push(after.date, after.date, after.id);
    }
    const rows = await db.getAllAsync<MovementRow>(
      `SELECT ${COLUMNS} FROM movements
       WHERE user_id = ? AND deleted_at IS NULL${filters}
       ORDER BY local_date DESC, id DESC LIMIT ?`,
      ...params,
      limit + 1,
    );
    const items = rows.slice(0, limit).map(toMovement);
    const last = items.at(-1);
    return { items, nextCursor: rows.length > limit && last ? { date: last.date, id: last.id } : null };
  },

  async totalsBetween(userId, from, to) {
    const range = [userId, from, to] as const;
    const [byType, byCategory] = await Promise.all([
      db.getAllAsync<{ type: MovementType; total: number; unnecessary: number; fixed: number }>(
        `SELECT type, SUM(amount_cents) AS total,
           SUM(CASE WHEN necessity = 'INNECESARIO' THEN amount_cents ELSE 0 END) AS unnecessary,
           SUM(CASE WHEN fixed_occurrence_id IS NOT NULL THEN amount_cents ELSE 0 END) AS fixed
         FROM movements WHERE user_id = ? AND deleted_at IS NULL AND local_date BETWEEN ? AND ?
         GROUP BY type`,
        ...range,
      ),
      db.getAllAsync<{ category_id: number; total: number; fixed: number }>(
        `SELECT category_id, SUM(amount_cents) AS total, SUM(CASE WHEN fixed_occurrence_id IS NOT NULL THEN amount_cents ELSE 0 END) AS fixed FROM movements
         WHERE user_id = ? AND deleted_at IS NULL AND local_date BETWEEN ? AND ? AND type = 'GASTO'
         GROUP BY category_id`,
        ...range,
      ),
    ]);
    const income = byType.find((r) => r.type === 'INGRESO');
    const expense = byType.find((r) => r.type === 'GASTO');
    return {
      incomeCents: income?.total ?? 0,
      expenseCents: expense?.total ?? 0,
      unnecessaryCents: expense?.unnecessary ?? 0,
      fixedCents: expense?.fixed ?? 0,
      byCategory: byCategory.map((r) => ({ categoryId: r.category_id, spentCents: r.total, fixedCents: r.fixed })),
    };
  },

  async monthlyFlow(userId, from, to) {
    return db.getAllAsync<{ month: string; incomeCents: number; expenseCents: number }>(
      `SELECT substr(local_date, 1, 7) AS month,
         SUM(CASE WHEN type = 'INGRESO' THEN amount_cents ELSE 0 END) AS incomeCents,
         SUM(CASE WHEN type = 'GASTO' THEN amount_cents ELSE 0 END) AS expenseCents
       FROM movements WHERE user_id = ? AND deleted_at IS NULL AND local_date BETWEEN ? AND ?
       GROUP BY 1 ORDER BY 1`,
      userId,
      from,
      to,
    );
  },

  async dailySpendBetween(userId, from, to) {
    return db.getAllAsync<{ date: string; cents: number }>(
      `SELECT local_date AS date, SUM(amount_cents) AS cents FROM movements
       WHERE user_id = ? AND deleted_at IS NULL AND type = 'GASTO' AND fixed_occurrence_id IS NULL AND local_date BETWEEN ? AND ?
       GROUP BY local_date`,
      userId,
      from,
      to,
    );
  },

  async lastExpenseDefaults(userId) {
    const row = await db.getFirstAsync<{ category_id: number; payment_method: PaymentMethod; card_id: number | null; account_id: number | null }>(
      `SELECT category_id, payment_method, card_id, account_id FROM movements
       WHERE user_id = ? AND type = 'GASTO' AND deleted_at IS NULL AND fixed_occurrence_id IS NULL
       ORDER BY local_date DESC, id DESC LIMIT 1`,
      userId,
    );
    return row ? { categoryId: row.category_id, paymentMethod: row.payment_method, cardId: row.card_id, accountId: row.account_id } : null;
  },

  async lastPlaceAt(userId) {
    const row = await db.getFirstAsync<{ lat: number; lng: number }>(
      'SELECT place_lat AS lat, place_lng AS lng FROM movements WHERE user_id = ? AND deleted_at IS NULL AND place_lat IS NOT NULL ORDER BY local_date DESC, id DESC LIMIT 1',
      userId,
    );
    return row ?? null;
  },

  // Una sola consulta. Por separado y no con OR: así cada parte usa su índice (ix_mov_place, ix_mov_as) y no recorre todo.
  async lastExpensesAt(userId, places) {
    if (places.length === 0) return new Map();
    const rows = await db.getAllAsync<{ name: string; category_id: number; payment_method: PaymentMethod; card_id: number | null; necessity: Necessity }>(
      `SELECT n.value AS name, m.category_id, m.payment_method, m.card_id, m.necessity
       FROM json_each(?) n JOIN movements m ON m.id = (
         SELECT id FROM (${lastNamed('place')} UNION ALL ${lastNamed('description')}) ORDER BY local_date DESC, id DESC LIMIT 1)`,
      JSON.stringify([...new Set(places)]),
      userId,
      userId,
    );
    return new Map(rows.map((r) => [r.name, { categoryId: r.category_id, paymentMethod: r.payment_method, cardId: r.card_id, necessity: r.necessity }]));
  },

  async findSimilar(userId, type, amountCents, date) {
    const row = await db.getFirstAsync<MovementRow>(
      `SELECT ${COLUMNS} FROM movements
       WHERE user_id = ? AND type = ? AND local_date = ? AND amount_cents = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`,
      userId,
      type,
      date,
      amountCents,
    );
    return row ? toMovement(row) : null;
  },

  async hasAny(userId) {
    const row = await db.getFirstAsync<{ one: number }>(
      'SELECT 1 AS one FROM movements WHERE user_id = ? AND deleted_at IS NULL LIMIT 1',
      userId,
    );
    return row !== null;
  },

  async receipts() {
    return (await db.getAllAsync<{ receipt: string }>('SELECT receipt FROM movements WHERE receipt IS NOT NULL')).map((r) => r.receipt);
  },
});
