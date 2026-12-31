import { type FixedFrequency, type FixedOccurrence, type FixedPayment, MONTHLY, type NewOccurrence } from '@/app/features/fixed-payments/domain/fixed-payment';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';
import type { Db } from '@/app/shared/data/sqlite/open-database';

interface PaymentRow {
  id: number;
  name: string;
  amount_cents: number;
  category_id: number;
  due_day: number;
  remind_days_before: number;
  start_month: string;
  frequency: FixedFrequency;
  anchor_date: string | null;
  end_date: string | null;
  active: number;
}

interface OccurrenceRow {
  id: number;
  fixed_payment_id: number;
  name: string;
  due_date: string;
  amount_cents: number;
  paid_movement_id: number | null;
  paid_date: string | null;
}

const toPayment = (r: PaymentRow): FixedPayment => ({
  id: r.id,
  name: r.name,
  amountCents: r.amount_cents,
  categoryId: r.category_id,
  dueDay: r.due_day,
  remindDaysBefore: r.remind_days_before,
  startMonth: r.start_month,
  frequency: r.frequency,
  anchorDate: r.anchor_date,
  endDate: r.end_date,
  active: r.active === 1,
});

const toOccurrence = (r: OccurrenceRow): FixedOccurrence => ({
  id: r.id,
  fixedPaymentId: r.fixed_payment_id,
  name: r.name,
  dueDate: r.due_date,
  amountCents: r.amount_cents,
  paidMovementId: r.paid_movement_id,
  paidDate: r.paid_date,
  paidOutsideApp: r.paid_date !== null && r.paid_movement_id === null,
});

const missingOf = (db: Db, items: NewOccurrence[]) =>
  db.getAllAsync<{ value: string }>(
    `SELECT value FROM json_each(?) WHERE NOT EXISTS (
       SELECT 1 FROM fixed_occurrences
       WHERE fixed_payment_id = value ->> 'fixedPaymentId' AND due_date BETWEEN value ->> 'from' AND value ->> 'to')`,
    JSON.stringify(items),
  );

/** Sin pagar al inicio de `asOf`: ver `pendingTotal`. */
const PENDING = `((o.paid_date IS NULL AND p.active = 1) OR (o.paid_movement_id IS NOT NULL AND o.paid_date >= ?))`;

export const sqliteFixedPaymentRepository = (db: Db): FixedPaymentRepository => ({
  async list(userId) {
    const rows = await db.getAllAsync<PaymentRow>(
      'SELECT * FROM fixed_payments WHERE user_id = ? ORDER BY active DESC, due_day, id',
      userId,
    );
    return rows.map(toPayment);
  },

  async create(userId, draft) {
    const d = { ...MONTHLY, ...draft };
    const r = await db.runAsync(
      `INSERT INTO fixed_payments (user_id, name, amount_cents, category_id, due_day, remind_days_before, start_month, frequency, anchor_date, end_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      userId,
      d.name,
      d.amountCents,
      d.categoryId,
      d.dueDay,
      d.remindDaysBefore,
      d.startMonth,
      d.frequency,
      d.anchorDate,
      d.endDate,
    );
    return { ...d, id: r.lastInsertRowId, active: true };
  },

  // Los vencimientos futuros sin pagar toman el monto nuevo; los pasados no cambian.
  // `start_month` avanza: con otra frecuencia u otro fin, los meses anteriores aparecerían como deudas.
  async update(userId, id, draft) {
    const d = { ...MONTHLY, ...draft };
    await db.runAsync(
      `UPDATE fixed_payments SET name = ?, amount_cents = ?, category_id = ?, due_day = ?, remind_days_before = ?,
         frequency = ?, anchor_date = ?, end_date = ?, start_month = ?
       WHERE id = ? AND user_id = ?`,
      d.name,
      d.amountCents,
      d.categoryId,
      d.dueDay,
      d.remindDaysBefore,
      d.frequency,
      d.anchorDate,
      d.endDate,
      d.startMonth,
      id,
      userId,
    );
    await db.runAsync(
      'DELETE FROM fixed_occurrences WHERE fixed_payment_id = ? AND user_id = ? AND paid_date IS NULL AND due_date >= ?',
      id,
      userId,
      `${d.startMonth}-01`,
    );
  },

  async deactivate(userId, id, fromDate) {
    await db.runAsync('UPDATE fixed_payments SET active = 0 WHERE id = ? AND user_id = ?', id, userId);
    await db.runAsync(
      'DELETE FROM fixed_occurrences WHERE fixed_payment_id = ? AND user_id = ? AND paid_date IS NULL AND due_date >= ?',
      id,
      userId,
      fromDate,
    );
  },

  // Se pide en cada cálculo del presupuesto y casi nunca falta nada: primero se lee, y solo se escribe si hace falta.
  async ensureOccurrences(userId, items) {
    const missing = await missingOf(db, items);
    if (missing.length === 0) return;
    await db.runAsync(
      `INSERT OR IGNORE INTO fixed_occurrences (user_id, fixed_payment_id, due_date, amount_cents)
       SELECT ?, value ->> 'fixedPaymentId', value ->> 'dueDate', value ->> 'amountCents' FROM json_each(?)
       WHERE NOT EXISTS (
         SELECT 1 FROM fixed_occurrences
         WHERE fixed_payment_id = value ->> 'fixedPaymentId' AND due_date BETWEEN value ->> 'from' AND value ->> 'to')`,
      userId,
      `[${missing.map((m) => m.value).join(',')}]`,
    );
  },

  // Los pendientes de un pago eliminado se ocultan: ya no se deben. Los pagados quedan como historial.
  async occurrences(userId, from, to) {
    const rows = await db.getAllAsync<OccurrenceRow>(
      `SELECT o.id, o.fixed_payment_id, p.name, o.due_date, o.amount_cents, o.paid_movement_id, o.paid_date
       FROM fixed_occurrences o JOIN fixed_payments p ON p.id = o.fixed_payment_id
       WHERE o.user_id = ? AND o.due_date BETWEEN ? AND ? AND (p.active = 1 OR o.paid_date IS NOT NULL)
       ORDER BY o.due_date, o.id`,
      userId,
      from,
      to,
    );
    return rows.map(toOccurrence);
  },

  /**
   * Pendientes al inicio de `asOf`: sin pagar (de pagos activos), o pagados con un movimiento
   * de hoy en adelante (a las 00:00 aún no estaban pagados). Los marcados como pagados fuera
   * de la app no tocan el saldo, así que nunca se reservan.
   */
  async pendingTotal(userId, until, asOf) {
    const row = await db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(o.amount_cents) AS total
       FROM fixed_occurrences o JOIN fixed_payments p ON p.id = o.fixed_payment_id
       WHERE o.user_id = ? AND o.due_date <= ?
         AND ${PENDING}`,
      userId,
      until,
      asOf,
    );
    return row?.total ?? 0;
  },

  pendingAfter: (userId, after, until, asOf) =>
    db.getAllAsync<{ dueDate: string; amountCents: number; frequency: FixedFrequency }>(
      `SELECT o.due_date AS dueDate, o.amount_cents AS amountCents, p.frequency
       FROM fixed_occurrences o JOIN fixed_payments p ON p.id = o.fixed_payment_id
       WHERE o.user_id = ? AND o.due_date > ? AND o.due_date <= ? AND ${PENDING}`,
      userId,
      after,
      until,
      asOf,
    ),

  lastDue: (userId) =>
    db.getAllAsync<{ fixedPaymentId: number; dueDate: string }>('SELECT fixed_payment_id AS fixedPaymentId, MAX(due_date) AS dueDate FROM fixed_occurrences WHERE user_id = ? GROUP BY fixed_payment_id', userId),

  anyMissing: async (items) => (await missingOf(db, items)).length > 0,

  async markPaid(userId, occurrenceId, paidDate, movementId) {
    await db.runAsync(
      'UPDATE fixed_occurrences SET paid_date = ?, paid_movement_id = ? WHERE id = ? AND user_id = ?',
      paidDate,
      movementId,
      occurrenceId,
      userId,
    );
  },

  async markPaidIfPending(userId, occurrenceId, paidDate, movementId) {
    const r = await db.runAsync(
      'UPDATE fixed_occurrences SET paid_date = ?, paid_movement_id = ? WHERE id = ? AND user_id = ? AND paid_date IS NULL',
      paidDate,
      movementId,
      occurrenceId,
      userId,
    );
    return r.changes > 0;
  },

  async markUnpaid(userId, occurrenceId) {
    await db.runAsync(
      'UPDATE fixed_occurrences SET paid_date = NULL, paid_movement_id = NULL WHERE id = ? AND user_id = ?',
      occurrenceId,
      userId,
    );
  },
});
