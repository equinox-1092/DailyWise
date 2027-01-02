import type { BackupData, BackupRepository } from '@/app/features/backup/domain/backup-repository';
import type { Db } from '@/app/shared/data/sqlite/open-database';

const bool = (v: number) => v === 1;
const int = (v: boolean) => (v ? 1 : 0);

/** Tablas del usuario en orden de borrado (hijas antes que padres). */
const USER_TABLES = [
  'pending_movements',
  'day_confirmations',
  'month_closures',
  'daily_budget_snapshots',
  'savings_entries',
  'savings_carry',
  'goals',
  'movements',
  'card_payments',
  'credit_cards',
  'debt_payments',
  'debts',
  'fixed_occurrences',
  'fixed_payments',
  'categories',
  'help_seen',
  'setup_progress',
  // Al final: los movimientos, pagos y ahorros apuntan a ellas.
  'transfers',
  'accounts',
] as const;

const clearTables = async (db: Db, userId: number) => {
  for (const table of USER_TABLES) await db.runAsync(`DELETE FROM ${table} WHERE user_id = ?`, userId);
};

export const sqliteBackupRepository = (db: Db): BackupRepository => ({
  clear: (userId) => clearTables(db, userId),

  async photoCount(userId) {
    const row = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM movements WHERE user_id = ? AND deleted_at IS NULL AND receipt IS NOT NULL',
      userId,
    );
    return row?.count ?? 0;
  },

  async read(userId) {
    const all = <T>(sql: string) => db.getAllAsync<T>(sql, userId);
    const [settings, help, categories, payments, occurrences, movements, goals, savings, snapshots, confirmations, closures, cards, cardPayments, debts, debtPayments, carry, accounts, transfers] = await Promise.all([
      db.getFirstAsync<{ profile_json: string | null; tutorial_seen: number }>('SELECT profile_json, tutorial_seen FROM user_settings WHERE user_id = ?', userId),
      all<{ key: string }>('SELECT key FROM help_seen WHERE user_id = ? ORDER BY key'),
      all<{ id: number; name: string; icon: string; monthly_budget_cents: number; sort_order: number; archived: number }>(
        'SELECT id, name, icon, monthly_budget_cents, sort_order, archived FROM categories WHERE user_id = ? ORDER BY id',
      ),
      all<{ id: number; name: string; amount_cents: number; category_id: number; due_day: number; remind_days_before: number; start_month: string; active: number; frequency: BackupData['fixedPayments'][number]['frequency']; anchor_date: string | null; end_date: string | null }>(
        'SELECT id, name, amount_cents, category_id, due_day, remind_days_before, start_month, active, frequency, anchor_date, end_date FROM fixed_payments WHERE user_id = ? ORDER BY id',
      ),
      all<{ id: number; fixed_payment_id: number; due_date: string; amount_cents: number; paid_movement_id: number | null; paid_date: string | null }>(
        'SELECT id, fixed_payment_id, due_date, amount_cents, paid_movement_id, paid_date FROM fixed_occurrences WHERE user_id = ? ORDER BY id',
      ),
      // Los eliminados (pendientes de deshacer) no se respaldan.
      all<{ id: number; type: 'INGRESO' | 'GASTO'; amount_cents: number; local_date: string; category_id: number | null; description: string; payment_method: BackupData['movements'][number]['paymentMethod']; necessity: BackupData['movements'][number]['necessity']; notes: string; fixed_occurrence_id: number | null; created_at: number; card_id: number | null; installments: number; receipt: string | null; is_salary: number | null; place: string; place_lat: number | null; place_lng: number | null; account_id: number | null }>(
        `SELECT id, type, amount_cents, local_date, category_id, description, payment_method, necessity, notes, fixed_occurrence_id, created_at, card_id, installments, receipt, is_salary, place, place_lat, place_lng, account_id
         FROM movements WHERE user_id = ? AND deleted_at IS NULL ORDER BY local_date, id`,
      ),
      all<{ id: number; name: string; target_cents: number; created_on: string; archived_at: number | null; deadline: string | null }>(
        'SELECT id, name, target_cents, created_on, archived_at, deadline FROM goals WHERE user_id = ? ORDER BY id',
      ),
      all<{ local_date: string; amount_cents: number; goal_id: number | null; created_at: number; auto: number; income_id: number | null; account_id: number | null }>(
        'SELECT local_date, amount_cents, goal_id, created_at, auto, income_id, account_id FROM savings_entries WHERE user_id = ? ORDER BY local_date, id',
      ),
      all<{ local_date: string; budget_cents: number; free_cents: number; shortfall_cents: number; available_cents: number; pending_savings_cents: number; pending_fixed_cents: number; cushion_cents: number; days_to_cover: number; window_end: string; window_reason: BackupData['budgetSnapshots'][number]['windowReason']; computed_at: number; salary_cents: number; cap_cents: number | null; stale: number }>(
        'SELECT * FROM daily_budget_snapshots WHERE user_id = ? ORDER BY local_date',
      ),
      all<{ local_date: string; created_at: number }>('SELECT local_date, created_at FROM day_confirmations WHERE user_id = ? ORDER BY local_date'),
      all<{ month: string; daily_streak_end: number; daily_best_end: number; savings_outcome: BackupData['monthClosures'][number]['savingsOutcome']; monthly_streak_end: number; monthly_best_end: number; closed_at: number }>(
        'SELECT * FROM month_closures WHERE user_id = ? ORDER BY month',
      ),
      all<Omit<BackupData['creditCards'][number], 'archived'> & { archived: number }>(
        'SELECT id, name, closing_day AS closingDay, due_day AS dueDay, opening_cents AS openingCents, created_on AS createdOn, archived FROM credit_cards WHERE user_id = ? ORDER BY id',
      ),
      all<BackupData['cardPayments'][number]>(
        'SELECT card_id AS cardId, local_date AS date, amount_cents AS amountCents, created_at AS createdAt, account_id AS accountId FROM card_payments WHERE user_id = ? ORDER BY id',
      ),
      all<Omit<BackupData['debts'][number], 'movesCash'> & { movesCash: number }>(
        `SELECT id, direction, person, amount_cents AS amountCents, due_date AS dueDate, moves_cash AS movesCash, created_on AS createdOn, closed_on AS closedOn, account_id AS accountId
         FROM debts WHERE user_id = ? AND deleted_at IS NULL ORDER BY id`,
      ),
      all<BackupData['debtPayments'][number]>(
        `SELECT p.debt_id AS debtId, p.local_date AS date, p.amount_cents AS amountCents, p.created_at AS createdAt, p.account_id AS accountId
         FROM debt_payments p JOIN debts d ON d.id = p.debt_id WHERE p.user_id = ? AND d.deleted_at IS NULL ORDER BY p.id`,
      ),
      all<{ month: string; amount_cents: number; advance_cents: number; waived_cents: number; counted_cents: number; last_target_cents: number | null }>('SELECT * FROM savings_carry WHERE user_id = ? ORDER BY month'),
      all<Omit<BackupData['accounts'][number], 'archived'> & { archived: number }>('SELECT id, name, kind, created_on AS createdOn, archived FROM accounts WHERE user_id = ? ORDER BY id'),
      all<BackupData['transfers'][number]>('SELECT from_account_id AS fromId, to_account_id AS toId, amount_cents AS amountCents, local_date AS date, created_at AS createdAt FROM transfers WHERE user_id = ? ORDER BY local_date, id'),
    ]);
    const live = new Set(movements.map((m) => m.id));
    return {
      profile: settings?.profile_json ? JSON.parse(settings.profile_json) : null,
      tutorialSeen: settings?.tutorial_seen === 1,
      helpSeen: help.map((h) => h.key),
      categories: categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon, monthlyBudgetCents: c.monthly_budget_cents, sortOrder: c.sort_order, archived: bool(c.archived) })),
      fixedPayments: payments.map((p) => ({
        id: p.id, name: p.name, amountCents: p.amount_cents, categoryId: p.category_id, dueDay: p.due_day,
        remindDaysBefore: p.remind_days_before, startMonth: p.start_month, active: bool(p.active),
        frequency: p.frequency, anchorDate: p.anchor_date, endDate: p.end_date,
      })),
      // Un pago hecho con un movimiento eliminado (pendiente de deshacer) se respalda como pendiente.
      fixedOccurrences: occurrences.map((o) => {
        const paidByLive = o.paid_movement_id === null || live.has(o.paid_movement_id);
        return {
          id: o.id, fixedPaymentId: o.fixed_payment_id, dueDate: o.due_date, amountCents: o.amount_cents,
          paidMovementId: paidByLive ? o.paid_movement_id : null, paidDate: paidByLive ? o.paid_date : null,
        };
      }),
      movements: movements.map((m) => ({
        id: m.id, type: m.type, amountCents: m.amount_cents, date: m.local_date, categoryId: m.category_id, description: m.description,
        paymentMethod: m.payment_method, necessity: m.necessity, notes: m.notes, fixedOccurrenceId: m.fixed_occurrence_id, createdAt: m.created_at,
        cardId: m.card_id, installments: m.installments, receipt: m.receipt, isSalary: m.is_salary === null ? null : bool(m.is_salary), place: m.place,
        placeAt: m.place_lat === null || m.place_lng === null ? null : { lat: m.place_lat, lng: m.place_lng }, accountId: m.account_id,
      })),
      accounts: accounts.map((a) => ({ ...a, archived: bool(a.archived) })),
      transfers: transfers.map((x) => ({ ...x })),
      // Copias simples: las filas de SQLite no son objetos comunes.
      creditCards: cards.map((c) => ({ ...c, archived: bool(c.archived) })),
      cardPayments: cardPayments.map((p) => ({ ...p })),
      debts: debts.map((d) => ({ ...d, movesCash: bool(d.movesCash) })),
      debtPayments: debtPayments.map((p) => ({ ...p })),
      goals: goals.map((g) => ({ id: g.id, name: g.name, targetCents: g.target_cents, createdOn: g.created_on, archivedAt: g.archived_at, deadline: g.deadline })),
      savingsEntries: savings.map((s) => ({ date: s.local_date, amountCents: s.amount_cents, goalId: s.goal_id, createdAt: s.created_at, auto: bool(s.auto), incomeId: s.income_id !== null && live.has(s.income_id) ? s.income_id : null, accountId: s.account_id })),
      savingsCarry: carry.map((x) => ({ month: x.month, cents: x.amount_cents, advanceCents: x.advance_cents, waivedCents: x.waived_cents, countedCents: x.counted_cents, lastTargetCents: x.last_target_cents })),
      budgetSnapshots: snapshots.map((s) => ({
        date: s.local_date, budgetCents: s.budget_cents, freeCents: s.free_cents, shortfallCents: s.shortfall_cents, availableCents: s.available_cents,
        pendingSavingsCents: s.pending_savings_cents, pendingFixedCents: s.pending_fixed_cents, cushionCents: s.cushion_cents,
        daysToCover: s.days_to_cover, windowEnd: s.window_end, windowReason: s.window_reason, computedAt: s.computed_at,
        salaryCents: s.salary_cents, capCents: s.cap_cents, stale: bool(s.stale),
      })),
      dayConfirmations: confirmations.map((c) => ({ date: c.local_date, createdAt: c.created_at })),
      monthClosures: closures.map((c) => ({
        month: c.month, dailyStreakEnd: c.daily_streak_end, dailyBestEnd: c.daily_best_end, savingsOutcome: c.savings_outcome,
        monthlyStreakEnd: c.monthly_streak_end, monthlyBestEnd: c.monthly_best_end, closedAt: c.closed_at,
      })),
    };
  },

  async replace(userId, d) {
    await clearTables(db, userId);
    const insert = async (sql: string, ...params: (string | number | null)[]) => (await db.runAsync(sql, userId, ...params)).lastInsertRowId;
    const mapped = (map: Map<number, number>, oldId: number) => {
      const newId = map.get(oldId);
      if (newId === undefined) throw new Error(`referencia ${oldId}`); // parseBackup ya lo verificó
      return newId;
    };

    const cats = new Map<number, number>();
    for (const c of d.categories) {
      cats.set(c.id, await insert('INSERT INTO categories (user_id, name, icon, monthly_budget_cents, sort_order, archived) VALUES (?, ?, ?, ?, ?, ?)',
        c.name, c.icon, c.monthlyBudgetCents, c.sortOrder, int(c.archived)));
    }
    const pays = new Map<number, number>();
    for (const p of d.fixedPayments) {
      pays.set(p.id, await insert(
        'INSERT INTO fixed_payments (user_id, name, amount_cents, category_id, due_day, remind_days_before, start_month, active, frequency, anchor_date, end_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        p.name, p.amountCents, mapped(cats, p.categoryId), p.dueDay, p.remindDaysBefore, p.startMonth, int(p.active),
        p.frequency, p.anchorDate, p.endDate));
    }
    // Vencimientos primero sin pago: el movimiento que los paga aún no existe.
    const occs = new Map<number, number>();
    for (const o of d.fixedOccurrences) {
      occs.set(o.id, await insert('INSERT INTO fixed_occurrences (user_id, fixed_payment_id, due_date, amount_cents) VALUES (?, ?, ?, ?)',
        mapped(pays, o.fixedPaymentId), o.dueDate, o.amountCents));
    }
    const accounts = new Map<number, number>();
    for (const a of d.accounts) accounts.set(a.id, await insert('INSERT INTO accounts (user_id, name, kind, created_on, archived) VALUES (?, ?, ?, ?, ?)', a.name, a.kind, a.createdOn, int(a.archived)));
    const account = (oldId: number | null) => (oldId === null ? null : mapped(accounts, oldId));
    for (const x of d.transfers) await insert('INSERT INTO transfers (user_id, from_account_id, to_account_id, amount_cents, local_date, created_at) VALUES (?, ?, ?, ?, ?, ?)', account(x.fromId), account(x.toId), x.amountCents, x.date, x.createdAt);
    const cards = new Map<number, number>();
    for (const c of d.creditCards) {
      cards.set(c.id, await insert('INSERT INTO credit_cards (user_id, name, closing_day, due_day, opening_cents, created_on, archived) VALUES (?, ?, ?, ?, ?, ?, ?)',
        c.name, c.closingDay, c.dueDay, c.openingCents, c.createdOn, int(c.archived)));
    }
    for (const p of d.cardPayments) {
      await insert('INSERT INTO card_payments (user_id, card_id, local_date, amount_cents, created_at, account_id) VALUES (?, ?, ?, ?, ?, ?)', mapped(cards, p.cardId), p.date, p.amountCents, p.createdAt, account(p.accountId));
    }
    const debts = new Map<number, number>();
    for (const x of d.debts) {
      debts.set(x.id, await insert('INSERT INTO debts (user_id, direction, person, amount_cents, due_date, moves_cash, created_on, closed_on, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        x.direction, x.person, x.amountCents, x.dueDate, int(x.movesCash), x.createdOn, x.closedOn, account(x.accountId)));
    }
    for (const p of d.debtPayments) {
      await insert('INSERT INTO debt_payments (user_id, debt_id, local_date, amount_cents, created_at, account_id) VALUES (?, ?, ?, ?, ?, ?)', mapped(debts, p.debtId), p.date, p.amountCents, p.createdAt, account(p.accountId));
    }
    const movs = new Map<number, number>();
    for (const m of d.movements) {
      movs.set(m.id, await insert(
        `INSERT INTO movements (user_id, type, amount_cents, local_date, category_id, description, payment_method, necessity, notes, fixed_occurrence_id, created_at, card_id, installments, receipt, is_salary, place, place_lat, place_lng, account_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        m.type, m.amountCents, m.date, m.categoryId === null ? null : mapped(cats, m.categoryId), m.description, m.paymentMethod,
        m.necessity, m.notes, m.fixedOccurrenceId === null ? null : mapped(occs, m.fixedOccurrenceId), m.createdAt,
        m.cardId === null ? null : mapped(cards, m.cardId), m.installments, m.receipt, m.isSalary === null ? null : int(m.isSalary), m.place, m.placeAt?.lat ?? null, m.placeAt?.lng ?? null, account(m.accountId)));
    }
    for (const o of d.fixedOccurrences) {
      if (o.paidDate === null) continue;
      await db.runAsync('UPDATE fixed_occurrences SET paid_movement_id = ?, paid_date = ? WHERE id = ?',
        o.paidMovementId === null ? null : mapped(movs, o.paidMovementId), o.paidDate, mapped(occs, o.id));
    }
    const goals = new Map<number, number>();
    for (const g of d.goals) {
      goals.set(g.id, await insert('INSERT INTO goals (user_id, name, target_cents, created_on, archived_at, deadline) VALUES (?, ?, ?, ?, ?, ?)',
        g.name, g.targetCents, g.createdOn, g.archivedAt, g.deadline));
    }
    for (const s of d.savingsEntries) {
      await insert('INSERT INTO savings_entries (user_id, local_date, amount_cents, goal_id, created_at, auto, income_id, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        s.date, s.amountCents, s.goalId === null ? null : mapped(goals, s.goalId), s.createdAt, int(s.auto), s.incomeId === null ? null : mapped(movs, s.incomeId), account(s.accountId));
    }
    for (const x of d.savingsCarry ?? []) await insert('INSERT INTO savings_carry (user_id, month, amount_cents, advance_cents, waived_cents, counted_cents, last_target_cents) VALUES (?, ?, ?, ?, ?, ?, ?)', x.month, x.cents, x.advanceCents, x.waivedCents, x.countedCents, x.lastTargetCents);
    for (const s of d.budgetSnapshots) {
      await insert(
        `INSERT INTO daily_budget_snapshots (user_id, local_date, budget_cents, free_cents, shortfall_cents, available_cents, pending_savings_cents,
           pending_fixed_cents, cushion_cents, days_to_cover, window_end, window_reason, computed_at, salary_cents, cap_cents, stale) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        s.date, s.budgetCents, s.freeCents, s.shortfallCents, s.availableCents, s.pendingSavingsCents, s.pendingFixedCents,
        s.cushionCents, s.daysToCover, s.windowEnd, s.windowReason, s.computedAt, s.salaryCents, s.capCents, int(s.stale));
    }
    for (const c of d.dayConfirmations) await insert('INSERT INTO day_confirmations (user_id, local_date, created_at) VALUES (?, ?, ?)', c.date, c.createdAt);
    for (const c of d.monthClosures) {
      await insert(
        `INSERT INTO month_closures (user_id, month, daily_streak_end, daily_best_end, savings_outcome, monthly_streak_end, monthly_best_end, closed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        c.month, c.dailyStreakEnd, c.dailyBestEnd, c.savingsOutcome, c.monthlyStreakEnd, c.monthlyBestEnd, c.closedAt);
    }
    for (const key of d.helpSeen) await insert('INSERT OR IGNORE INTO help_seen (user_id, key) VALUES (?, ?)', key);
    await db.runAsync(
      `INSERT INTO user_settings (user_id, profile_json, tutorial_seen) VALUES (?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET profile_json = excluded.profile_json, tutorial_seen = excluded.tutorial_seen`,
      userId, d.profile ? JSON.stringify(d.profile) : null, int(d.tutorialSeen));
  },
});
