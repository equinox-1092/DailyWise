import type { MovementType } from '@/app/features/movements/domain/movement';
import type { DetectionRepository } from '@/app/features/detections/domain/detection-repository';
import { PAYMENT_APPS } from '@/app/features/detections/domain/parsers/sources';
import type { PendingMovement, PendingSource } from '@/app/features/detections/domain/pending-movement';
import type { Db } from '@/app/shared/data/sqlite/open-database';

interface PendingRow {
  id: number;
  source: PendingSource;
  type: MovementType | null;
  amount_cents: number;
  notified_at: number;
  counterparty: string | null;
  reason: string | null;
  possible_duplicate: number;
  attempt: number;
}

const COLUMNS = 'id, source, type, amount_cents, notified_at, counterparty, reason, possible_duplicate, attempt';

const toPending = (r: PendingRow): PendingMovement => ({
  id: r.id,
  source: r.source,
  type: r.type,
  amountCents: r.amount_cents,
  notifiedAt: r.notified_at,
  counterparty: r.counterparty,
  reason: r.reason,
  possibleDuplicate: r.possible_duplicate === 1,
  attempt: r.attempt,
});

/** Solo apps que siguen en la lista blanca. */
const parseApps = (json: string): string[] => {
  const saved: unknown = JSON.parse(json);
  return Array.isArray(saved) ? PAYMENT_APPS.map((a) => a.packageName).filter((p) => saved.includes(p)) : [];
};

export const sqliteDetectionRepository = (db: Db): DetectionRepository => ({
  async settings(userId) {
    const row = await db.getFirstAsync<{ enabled_at: number | null; apps_json: string }>(
      'SELECT enabled_at, apps_json FROM detection_settings WHERE user_id = ?',
      userId,
    );
    return row ? { enabledAt: row.enabled_at, apps: parseApps(row.apps_json) } : { enabledAt: null, apps: [] };
  },

  async saveSettings(userId, { enabledAt, apps }) {
    await db.runAsync(
      `INSERT INTO detection_settings (user_id, enabled_at, apps_json) VALUES (?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET enabled_at = excluded.enabled_at, apps_json = excluded.apps_json`,
      userId,
      enabledAt,
      JSON.stringify(apps),
    );
  },

  seenBetween: (userId, amountCents, from, to) =>
    db.getAllAsync<{ fingerprint: string; notifiedAt: number; type: MovementType | null }>(
      `SELECT fingerprint, notified_at AS notifiedAt, type FROM pending_movements
       WHERE user_id = ? AND amount_cents = ? AND notified_at BETWEEN ? AND ?`,
      userId,
      amountCents,
      from,
      to,
    ),

  async add(userId, p, { fingerprint, notifiedAt }, possibleDuplicate) {
    const result = await db.runAsync(
      `INSERT INTO pending_movements (user_id, source, type, amount_cents, notified_at, counterparty, reason, fingerprint, possible_duplicate)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, fingerprint, notified_at) DO NOTHING`,
      userId,
      p.source,
      p.type,
      p.amountCents,
      notifiedAt,
      p.counterparty,
      p.reason,
      fingerprint,
      possibleDuplicate ? 1 : 0,
    );
    return result.changes > 0;
  },

  async list(userId) {
    const rows = await db.getAllAsync<PendingRow>(
      `SELECT ${COLUMNS} FROM pending_movements WHERE user_id = ? AND status = 'PENDIENTE' ORDER BY notified_at DESC, id DESC`,
      userId,
    );
    return rows.map(toPending);
  },

  async find(userId, id) {
    const row = await db.getFirstAsync<PendingRow>(
      `SELECT ${COLUMNS} FROM pending_movements WHERE id = ? AND user_id = ? AND status = 'PENDIENTE'`,
      id,
      userId,
    );
    return row ? toPending(row) : null;
  },

  async summary(userId) {
    const row = await db.getFirstAsync<{ count: number; total: number }>(
      `SELECT COUNT(*) AS count, COALESCE(SUM(amount_cents), 0) AS total FROM pending_movements WHERE user_id = ? AND status = 'PENDIENTE'`,
      userId,
    );
    return { count: row?.count ?? 0, totalCents: row?.total ?? 0 };
  },

  async resolve(userId, ids, status, at) {
    await db.runAsync(
      `UPDATE pending_movements SET status = ?, resolved_at = ?, counterparty = NULL, reason = NULL
       WHERE id IN (SELECT value FROM json_each(?)) AND user_id = ? AND status = 'PENDIENTE'`,
      status,
      at,
      JSON.stringify(ids),
      userId,
    );
  },

  async reopen(userId, pending) {
    await db.runAsync(
      `UPDATE pending_movements SET status = 'PENDIENTE', resolved_at = NULL, attempt = attempt + 1,
         counterparty = json_extract(old.value, '$.counterparty'), reason = json_extract(old.value, '$.reason')
       FROM json_each(?) old
       WHERE pending_movements.id = json_extract(old.value, '$.id') AND user_id = ? AND status <> 'PENDIENTE'`,
      JSON.stringify(pending.map(({ id, counterparty, reason }) => ({ id, counterparty, reason }))),
      userId,
    );
  },

  async purgeResolvedBefore(timestamp) {
    await db.runAsync('DELETE FROM pending_movements WHERE resolved_at < ?', timestamp);
  },

  async clear(userId) {
    await db.runAsync('DELETE FROM pending_movements WHERE user_id = ?', userId);
  },
});
