/** Cuántas consultas hace cada pantalla. Que haya más filas no puede significar más consultas, ni recorrer toda la tabla. */
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const start = async () => {
  const app = setupApp();
  const user = (await app.auth.register('ana', 'clave1234')).id;
  const profile = await app.onboarding.completeSetup(user, draftA);
  const [category] = await app.categoryCatalog.listCategories(user);
  const { queries, explain } = app.db as unknown as { queries: { sql: string; params: (string | number)[] }[]; explain: (sql: string, ...params: unknown[]) => string[] };
  /** Consultas que llegan a SQLite, sin nada recordado de antes. */
  const count = async (work: () => Promise<unknown>) => {
    await app.db.execAsync('SELECT 1');
    queries.length = 0;
    await work();
    return queries.length;
  };
  return { app, user, profile, category, queries, explain, count };
};
type Setup = Awaited<ReturnType<typeof start>>;

const addGoals = async ({ app, user }: Setup, from: number, to: number) => {
  for (let i = from; i < to; i += 1) await app.goals.save(user, null, { name: `Meta ${i}`, targetCents: 10_000, deadline: null });
};
const addPending = async ({ app, user }: Setup, from: number, to: number) => {
  for (let i = from; i < to; i += 1) {
    await app.db.runAsync(
      `INSERT INTO pending_movements (user_id, source, type, amount_cents, notified_at, counterparty, fingerprint) VALUES (?, 'YAPE', 'GASTO', ?, ?, ?, ?)`,
      user, 100 + i, 1_797_000_000_000 + i, `Persona ${i}`, String(i).padStart(64, '0'),
    );
  }
};

it('metas y pendientes: las mismas consultas con 2 que con 20', async () => {
  const s = await start();
  const { app, user, count } = s;
  await addGoals(s, 0, 2);
  await addPending(s, 0, 2);
  const goals = await count(() => app.goals.list(user));
  const pending = await count(() => app.detections.list(user));
  await addGoals(s, 2, 20);
  await addPending(s, 2, 20);
  expect(await count(() => app.goals.list(user))).toBe(goals);
  expect(await count(() => app.detections.list(user))).toBe(pending);
});

it('descartar varios y deshacerlo es una consulta por paso, y cada uno recupera sus textos', async () => {
  const s = await start();
  const { app, user, count } = s;
  await addPending(s, 0, 20);
  const before = await app.detections.list(user);
  let undo = async () => {};
  expect(await count(async () => ({ undo } = await app.detections.discard(user, before.map((p) => p.pending.id))))).toBeLessThanOrEqual(2);
  expect(await app.detections.list(user)).toEqual([]);
  expect(await count(() => undo())).toBe(1);
  const names = (items: typeof before) => items.map((p) => [p.pending.id, p.pending.counterparty]);
  expect(names(await app.detections.list(user))).toEqual(names(before));
});

it('la sugerencia de cada pendiente sale del último gasto con ese nombre, sin distinguir mayúsculas', async () => {
  const s = await start();
  const { app, user, category } = s;
  const [, other] = await app.categoryCatalog.listCategories(user);
  await addPending(s, 0, 2);
  await app.movements.add(user, { ...expense(500, other.id, '2026-12-16'), description: 'PERSONA 0' });
  await app.movements.add(user, { ...expense(500, category.id, '2026-12-16'), description: 'persona 0' });
  const items = await app.detections.list(user);
  expect(items.map((i) => [i.pending.counterparty, i.draft.categoryId])).toEqual([['Persona 1', null], ['Persona 0', category.id]]);
});

it('volver a pedir lo mismo no consulta otra vez; un cambio sí se ve enseguida', async () => {
  const { app, user, profile, category, queries } = await start();
  await app.budget.home(user, profile);
  await app.budget.home(user, profile);
  queries.length = 0;
  const before = await app.budget.home(user, profile);
  expect(queries.filter((q) => q.sql.trimStart().startsWith('SELECT'))).toEqual([]);
  await app.movements.add(user, expense(700, category.id));
  expect((await app.budget.home(user, profile)).spentTodayCents).toBe(before.spentTodayCents + 700);
});

it('lo leído dentro de una transacción que falla no se recuerda', async () => {
  const { app, user, category } = await start();
  const total = async () => (await app.db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM movements WHERE user_id = ?', user))?.n;
  await expect(
    app.db.withTransactionAsync(async () => {
      await app.db.runAsync(`INSERT INTO movements (user_id, type, amount_cents, local_date, category_id, payment_method, created_at) VALUES (?, 'GASTO', 1, '2026-12-16', ?, 'EFECTIVO', 1)`, user, category.id);
      expect(await total()).toBe(1);
      throw new Error('falla');
    }),
  ).rejects.toThrow('falla');
  expect(await total()).toBe(0);
});

it('ninguna pantalla recorre la tabla de movimientos', async () => {
  const s = await start();
  const { app, user, profile, category, queries, explain } = s;
  await addGoals(s, 0, 2);
  await addPending(s, 0, 2);
  for (let i = 0; i < 40; i += 1) await app.movements.add(user, { ...expense(100 + i, category.id), description: `Gasto ${i}` });
  await app.db.execAsync('SELECT 1');
  queries.length = 0;
  const month = '2026-12';
  await app.budget.home(user, profile);
  await app.budget.forecast(user, profile, 7);
  await app.streaks.summary(user, profile);
  await app.inbox.list(user, profile);
  await app.detections.list(user);
  await app.goals.list(user);
  await app.cards.list(user);
  await app.debts.list(user);
  await app.insights.thisWeek(user);
  await app.insights.monthTrend(user, month);
  await app.movements.defaults(user);
  await app.movements.page(user, { month, limit: 50 });
  await app.movements.page(user, { month, categoryId: category.id, limit: 50 });
  await app.movements.purgeDeleted();
  await app.debts.purgeDeleted();
  await app.detections.purge();
  const scans = queries.flatMap((q) => explain(q.sql, ...q.params).filter((d) => /^SCAN (movements|m|pending_movements|debt_payments)\b(?!.*INDEX)/.test(d)).map((d) => `${d}: ${q.sql}`));
  expect(scans).toEqual([]);
});
