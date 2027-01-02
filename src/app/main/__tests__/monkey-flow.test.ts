/**
 * Mono de pruebas: dos usuarios hacen acciones al azar con datos al azar, a veces dos a la vez.
 * Tras cada paso se comprueban las reglas que nunca pueden romperse. MONKEY_SEEDS cambia cuántas secuencias se juegan.
 */
import { addDays } from '@/app/shared/domain/calendar';
import type { Goal } from '@/app/features/goals/domain/goal';
import type { Movement } from '@/app/features/movements/domain/movement';
import { isDomainError } from '@/app/shared/domain/errors';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const SEEDS = Number(process.env.MONKEY_SEEDS ?? 20);
const STEPS = 180;

/** Azar repetible: la misma semilla da siempre la misma secuencia. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4_294_967_296;
};

/** Cada consulta busca filas que incumplen la regla. */
const BROKEN: Record<string, string> = {
  'monto que no es un entero positivo': `SELECT 1 FROM (SELECT amount_cents AS c FROM movements UNION ALL SELECT amount_cents FROM fixed_payments
    UNION ALL SELECT amount_cents FROM fixed_occurrences UNION ALL SELECT target_cents FROM goals) WHERE typeof(c) <> 'integer' OR c <= 0`,
  'categoría inexistente o ajena': `SELECT 1 FROM (SELECT user_id, category_id FROM movements UNION ALL SELECT user_id, category_id FROM fixed_payments) x
    LEFT JOIN categories c ON c.id = x.category_id AND c.user_id = x.user_id WHERE x.category_id IS NOT NULL AND c.id IS NULL`,
  'vencimiento sin su pago fijo': `SELECT 1 FROM fixed_occurrences o LEFT JOIN fixed_payments p ON p.id = o.fixed_payment_id AND p.user_id = o.user_id WHERE p.id IS NULL`,
  'pagado sin un gasto vivo que lo pague': `SELECT 1 FROM fixed_occurrences o LEFT JOIN movements m ON m.id = o.paid_movement_id AND m.user_id = o.user_id AND m.deleted_at IS NULL
    AND m.fixed_occurrence_id = o.id AND m.type = 'GASTO' WHERE o.paid_movement_id IS NOT NULL AND m.id IS NULL`,
  'gasto de un pago que figura pendiente': `SELECT 1 FROM movements m LEFT JOIN fixed_occurrences o ON o.id = m.fixed_occurrence_id AND o.paid_movement_id = m.id
    WHERE m.deleted_at IS NULL AND m.fixed_occurrence_id IS NOT NULL AND o.id IS NULL`,
  'aporte a una meta inexistente o ajena': `SELECT 1 FROM savings_entries s LEFT JOIN goals g ON g.id = s.goal_id AND g.user_id = s.user_id WHERE s.goal_id IS NOT NULL AND g.id IS NULL`,
  'meta con ahorro negativo': `SELECT 1 FROM savings_entries WHERE goal_id IS NOT NULL GROUP BY goal_id HAVING SUM(amount_cents) < 0`,
  'ahorro sin meta negativo': `SELECT 1 FROM savings_entries WHERE goal_id IS NULL GROUP BY user_id HAVING SUM(amount_cents) < 0`,
  'usuario sin categorías activas': `SELECT 1 FROM users u WHERE NOT EXISTS (SELECT 1 FROM categories c WHERE c.user_id = u.id AND c.archived = 0)`,
  'dos vencimientos del mismo pago en un mes': `SELECT 1 FROM fixed_occurrences GROUP BY fixed_payment_id, substr(due_date, 1, 7) HAVING COUNT(*) > 1`,
  'operación en una cuenta inexistente o ajena': `SELECT 1 FROM (SELECT user_id, account_id FROM movements UNION ALL SELECT user_id, account_id FROM card_payments UNION ALL SELECT user_id, account_id FROM debts
    UNION ALL SELECT user_id, account_id FROM debt_payments UNION ALL SELECT user_id, account_id FROM savings_entries UNION ALL SELECT user_id, from_account_id FROM transfers UNION ALL SELECT user_id, to_account_id FROM transfers) x
    LEFT JOIN accounts a ON a.id = x.account_id AND a.user_id = x.user_id WHERE x.account_id IS NOT NULL AND a.id IS NULL`,
  'compra con tarjeta que además sale de una cuenta': `SELECT 1 FROM movements WHERE card_id IS NOT NULL AND account_id IS NOT NULL`,
  'racha negativa': `SELECT 1 FROM month_closures WHERE daily_streak_end < 0 OR monthly_streak_end < 0`,
};
const TABLES = ['categories', 'fixed_payments', 'fixed_occurrences', 'movements', 'goals', 'savings_entries', 'day_confirmations', 'month_closures', 'daily_budget_snapshots', 'user_settings', 'accounts', 'transfers'];

const play = async (seed: number, worked: Map<string, number>, report: (problem: string, trail: string[]) => void) => {
  const next = random(seed * 7_919);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)];
  const app = setupApp();
  const users = [(await app.auth.register('ana', 'clave1234')).id, (await app.auth.register('beto', 'clave1234')).id];
  const profiles = new Map([
    // Ana con ahorro automático; Beto lo aparta a mano.
    [users[0], await app.budget.setSavingsPlan(users[0], await app.onboarding.completeSetup(users[0], draftA), { kind: 'INGRESO' })],
    [users[1], await app.onboarding.completeSetup(users[1], draftA)],
  ]);
  /** Casi siempre algo propio; a veces algo ajeno o que no existe. */
  const ids = async (table: string, user: number) => {
    const rows = await app.db.getAllAsync<{ id: number; user_id: number }>(`SELECT id, user_id FROM ${table}`);
    const own = rows.filter((r) => r.user_id === user).map((r) => r.id);
    return own.length > 0 && next() < 0.8 ? own : [...rows.map((r) => r.id), -1, 0, 9_999];
  };
  const dump = async (user: number) => JSON.stringify(await Promise.all(TABLES.map((table) => app.db.getAllAsync(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY 1, 2`, user))));
  let removed: [number, Movement][] = [];
  let removedGoals: [number, Goal][] = [];
  const trail: string[] = [];
  const seen = new Set<string>();
  const fail = (problem: string) => {
    if (seen.has(problem)) return;
    seen.add(problem);
    report(problem, [`semilla ${seed}`, ...trail.slice(-5)]);
  };

  for (let i = 0; i < STEPS; i++) {
    const user = pick(users);
    const other = users.find((x) => x !== user)!;
    const profile = profiles.get(user)!;
    const [cats, movs, pays, occs, goalIds] = await Promise.all(['categories', 'movements', 'fixed_payments', 'fixed_occurrences', 'goals'].map((table) => ids(table, user)));
    const accs = [null, null, ...(await ids('accounts', user))];
    /** Crear una cuenta puede cambiar el saldo inicial. */
    const reload = async () => void profiles.set(user, (await app.budget.loadProfile(user))!);
    const amount = () => (next() < 0.6 ? pick([1, 5, 1_999, 12_000]) : pick([190_000, 100_000_000, 100_000_001, 0, -5, 5.5, NaN, Infinity, 2 ** 53]));
    const draft = () => ({
      ...expense(amount(), pick(cats), pick(['2026-12-16', '2026-12-16', '2026-12-20', '2026-12-31', '1999-01-01', '2026-02-30', 'x'])),
      ...(next() < 0.3 && { type: 'INGRESO' as const, categoryId: null, necessity: null }),
      description: pick(['', 'ok', "'; DROP TABLE movements;--", 'x'.repeat(81)]),
      fixedOccurrenceId: next() < 0.1 ? pick(occs) : null,
      accountId: pick(accs),
    });
    const actions: Record<string, () => Promise<unknown>> = {
      registrar: () => app.movements.add(user, draft()),
      editar: () => app.movements.update(user, pick(movs), draft()),
      eliminar: async () => removed.push([user, await app.movements.remove(user, pick(movs))]),
      deshacer: async () => removed.length && app.movements.undoRemove(...pick(removed)),
      pagar: async () => {
        const occurrence = pick(await app.fixedPayments.upcomingOccurrences(user));
        const payment = (await app.fixedPayments.listFixedPayments(user)).find((p) => p.id === occurrence?.fixedPaymentId);
        if (occurrence && payment) await app.movements.payOccurrence(user, occurrence, payment, amount(), 'DEBITO');
      },
      saldar: () => app.fixedPayments.markOccurrenceSettled(user, pick(occs)),
      'pago fijo': () =>
        app.fixedPayments.saveFixedPayment(
          user,
          next() < 0.5 ? null : pick(pays),
          { name: pick(['Gas', 'Agua', '']), amountCents: amount(), categoryId: pick(cats), dueDay: pick([1, 18, 25, 31, 32]), remindDaysBefore: 1 },
          next() < 0.3,
        ),
      'quitar pago fijo': () => app.fixedPayments.deactivateFixedPayment(user, pick(pays)),
      archivar: () => app.categoryCatalog.setCategoryArchived(user, pick(cats), next() < 0.7),
      'quitar categoría': () => app.categoryCatalog.removeCategory(user, pick(cats), pick([null, ...cats])),
      meta: () => app.goals.save(user, next() < 0.6 ? null : pick(goalIds), { name: pick(['Viaje', 'Moto', '']), targetCents: amount() }),
      aportar: () => app.goals.contribute(user, profile, pick(goalIds), amount()),
      // De una con dinero: al azar casi nunca había qué retirar.
      retirar: async () => app.goals.withdraw(user, pick((await app.goals.list(user)).filter((g) => g.savedCents > 0).map((g) => g.id)) ?? -1, pick([1, amount()])),
      'quitar meta': async () => removedGoals.push([user, await app.goals.remove(user, pick(goalIds))]),
      'deshacer meta': async () => removedGoals.length && app.goals.undoRemove(...pick(removedGoals)),
      apartar: () => app.savings.setAside(user, profile, amount()),
      'retirar ahorro': () => app.savings.withdraw(user, amount()),
      'retirar para gastar': () => app.savings.withdraw(user, amount(), undefined, profile),
      'corregir ahorro': () => app.savings.releaseSpent(user, profile, `corregir-${Math.random()}`),
      'contar ahorro': () => app.budget.countSaved(user, profile, next() < 0.7),
      'no reservar': () => app.budget.skipCarried(user, profile),
      'comprar con tarjeta': async () => app.movements.add(user, { ...expense(amount(), pick(cats), app.budget.today()), paymentMethod: 'CREDITO', cardId: pick((await app.cards.list(user)).map((c) => c.id)) ?? null, installments: pick([1, 3]) }),
      'nueva tarjeta': () => app.cards.save(user, null, { name: pick(['Visa', 'Amex', 'Oh']), closingDay: pick([5, 20, 31]), dueDay: pick([1, 15, 30]), openingCents: pick([0, 7_000]) }),
      'pagar tarjeta': async () => app.cards.pay(user, pick((await app.cards.list(user)).map((c) => c.id)) ?? -1, amount()),
      'nueva deuda': () => app.debts.save(user, null, { direction: pick(['DEBO', 'ME_DEBEN'] as const), person: 'Luis', amountCents: amount(), dueDate: pick([null, '2026-12-28', '2027-01-20']), movesCash: next() < 0.7 }),
      'pagar deuda': async () => app.debts.pay(user, pick((await app.debts.list(user)).map((d) => d.id)) ?? -1, amount()),
      cuenta: () => app.accounts.create(user, { name: pick(['Yape', 'BCP', 'Alcancía', '']), kind: pick(['BANCO', 'BILLETERA'] as const), cents: pick([0, 5, 12_000, -1, 2 ** 53]), counted: next() < 0.5 }).finally(reload),
      'quitar cuenta': () => app.accounts.remove(user, pick(accs) ?? -1),
      transferir: () => app.accounts.transfer(user, pick(accs), pick(accs), pick([1, 5, amount()]), `t-${Math.random()}`),
      'quitar transferencia': async () => app.accounts.removeTransfer(user, pick(await app.accounts.transfers(user))?.id ?? -1),
      'apartar solo': () => app.savings.autoSave(user),
      'no gasté': () => app.streaks.confirmNoSpendToday(user),
      'ayer no gasté': () => app.streaks.confirmNoSpendYesterday(user, profile, addDays(app.budget.today(), pick([-1, -1, -2]))),
      rachas: () => app.streaks.summary(user, profile),
      metas: () => app.goals.list(user),
      inicio: () => app.budget.home(user, profile),
      'otro día': async () => app.setDay(pick(['2026-12-16', '2026-12-18', '2026-12-25', '2026-12-31', '2027-01-02'])),
      respaldar: async () => {
        profiles.set(user, await app.backup.restore(user, JSON.stringify(await app.backup.build(user))));
        removed = [];
        removedGoals = [];
      },
    };
    Object.keys(actions).forEach((name) => worked.set(name, worked.get(name) ?? 0));
    const first = pick(Object.keys(actions));
    const chosen = next() < 0.15 && first !== 'respaldar' ? [first, pick(Object.keys(actions).filter((a) => a !== 'respaldar'))] : [first];
    trail.push(chosen.join(' + '));
    const before = await dump(other);
    await Promise.all(chosen.map((name) => actions[name]().then(
      () => worked.set(name, worked.get(name)! + 1),
      (e: unknown) => isDomainError(e) || fail(`error sin explicar en "${name}": ${(e as Error).message}`),
    )));
    // "Deshacer" puede ser del otro usuario: ahí sí cambia.
    if (!chosen.some((name) => name.startsWith('deshacer')) && (await dump(other)) !== before) fail('cambió los datos de otro usuario');
    for (const [problem, sql] of Object.entries(BROKEN)) if (await app.db.getFirstAsync(sql)) fail(problem);

    if (i % 20 !== 19) continue;
    for (const id of users) {
      const p = profiles.get(id)!;
      const home = await app.budget.home(id, p);
      const rows = await app.db.getAllAsync<{ type: string; amount_cents: number }>(
        'SELECT type, amount_cents FROM movements WHERE user_id = ? AND deleted_at IS NULL AND card_id IS NULL AND local_date BETWEEN ? AND ?',
        id,
        p.openingDate,
        home.today,
      );
      const sum = rows.reduce((total, m) => total + (m.type === 'INGRESO' ? m.amount_cents : -m.amount_cents), 0);
      const other = await app.db.getFirstAsync<{ c: number }>(
        `SELECT COALESCE((SELECT -SUM(amount_cents) FROM card_payments WHERE user_id = ?1 AND local_date <= ?2), 0)
          + COALESCE((SELECT SUM(CASE direction WHEN 'DEBO' THEN amount_cents ELSE -amount_cents END) FROM debts WHERE user_id = ?1 AND moves_cash = 1 AND deleted_at IS NULL AND created_on <= ?2), 0)
          + COALESCE((SELECT SUM(CASE d.direction WHEN 'DEBO' THEN -x.amount_cents ELSE x.amount_cents END) FROM debt_payments x JOIN debts d ON d.id = x.debt_id WHERE x.user_id = ?1 AND d.deleted_at IS NULL AND x.local_date <= ?2), 0) AS c`,
        id,
        home.today,
      );
      if (home.balanceCents !== p.openingBalanceCents + sum + other!.c) fail('el saldo no es inicio + ingresos − gastos ± tarjetas y deudas');
      if ((await app.accounts.list(id)).reduce((total, a) => total + a.balanceCents, 0) !== home.balanceCents) fail('las cuentas no suman el saldo');
      const free = Math.max(0, await app.savings.spendable(id, p));
      if (home.remainingCents > free) fail('"te queda hoy" pasa del dinero libre');
      if (home.savings.pendingNowCents > free) fail('pide apartar más de lo que hay');
      if (home.surplusCents + Math.max(0, home.remainingCents) > free) fail('sobra más de lo que hay');
      const saved = await app.db.getFirstAsync<{ c: number }>('SELECT COALESCE(SUM(amount_cents), 0) AS c FROM savings_entries WHERE user_id = ? AND local_date <= ?', id, home.today);
      if ((await app.savings.spendable(id, p)) !== home.balanceCents - saved!.c) fail('lo disponible no es saldo − apartado');
      const month = home.today.slice(0, 7);
      const totals = await app.movements.monthTotals(id, month);
      const inMonth = await app.db.getFirstAsync<{ i: number; e: number }>(
        `SELECT COALESCE(SUM(CASE WHEN type = 'INGRESO' THEN amount_cents END), 0) AS i, COALESCE(SUM(CASE WHEN type = 'GASTO' THEN amount_cents END), 0) AS e
         FROM movements WHERE user_id = ? AND deleted_at IS NULL AND local_date LIKE ?`,
        id,
        `${month}-%`,
      );
      if (totals.incomeCents !== inMonth!.i || totals.expenseCents !== inMonth!.e || totals.byCategory.reduce((a, x) => a + x.spentCents, 0) !== inMonth!.e) fail('los totales del mes no suman sus movimientos');
      if ((await app.streaks.summary(id, p)).current < 0) fail('racha negativa');
      await app.backup.shareBackup(id).catch((e: Error & { field?: string }) => fail(`no se puede respaldar: ${e.field}`));
    }
  }
};

it(`${SEEDS} secuencias de ${STEPS} acciones no rompen ninguna regla`, async () => {
  const worked = new Map<string, number>();
  const problems = new Map<string, { veces: number; ejemplo: string[] }>();
  for (let seed = 1; seed <= SEEDS; seed++) {
    await play(seed, worked, (problem, trail) => {
      const p = problems.get(problem) ?? { veces: 0, ejemplo: trail };
      problems.set(problem, { ...p, veces: p.veces + 1 });
    });
  }
  expect(Object.fromEntries(problems)).toEqual({});
  // Si una acción nunca funciona, el mono no la está probando.
  expect([...worked].filter(([, times]) => times === 0)).toEqual([]);
}, 30_000 + SEEDS * 5_000);
