/**
 * Un usuario descuidado, impaciente o curioso: secuencias que no deben romper la app ni dejar datos que se contradigan.
 */
import { DatabaseSync } from 'node:sqlite';
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import { MIGRATIONS } from '@/app/shared/data/sqlite/migrations';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const start = async () => {
  const app = setupApp();
  const ana = (await app.auth.register('ana', 'clave1234')).id;
  const profile = await app.onboarding.completeSetup(ana, draftA);
  await app.budget.home(ana, profile);
  const [food] = await app.categoryCatalog.listCategories(ana);
  const payment = async (name: string) => (await app.fixedPayments.listFixedPayments(ana)).find((p) => p.name === name)!;
  const occurrences = async (name: string) => {
    const { id } = await payment(name);
    return (await app.fixedPayments.upcomingOccurrences(ana)).filter((o) => o.fixedPaymentId === id);
  };
  const salary = (amountCents: number, date: string) => app.movements.add(ana, { ...expense(amountCents, 0, date), type: 'INGRESO', categoryId: null, necessity: null });
  return { app, ana, profile, food, payment, occurrences, salary };
};
type Ctx = Awaited<ReturnType<typeof start>>;

/** Restaura un respaldo propio tras editarlo a mano. */
const forge = async (edit: (b: any) => void) => {
  const c = await start();
  const [light] = await c.occurrences('Luz');
  await c.app.movements.add(c.ana, expense(1_000, c.food.id));
  await c.app.movements.payOccurrence(c.ana, light, await c.payment('Luz'), 12_000, 'DEBITO');
  await c.app.goals.save(c.ana, null, { name: 'Laptop', targetCents: 100_000 });
  await c.app.goals.contribute(c.ana, c.profile, (await c.app.goals.list(c.ana))[0].id, 5_000);
  const b = JSON.parse(JSON.stringify(await c.app.backup.build(c.ana)));
  edit(b);
  return { ...c, restore: () => c.app.backup.restore(c.ana, JSON.stringify(b)) };
};

/** Ningún número calculado puede ser NaN ni infinito. */
const expectFinite = (value: unknown, path = ''): void => {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${path} = ${value}`);
  if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => expectFinite(v, `${path}.${k}`));
};

describe('pagos fijos', () => {
  const gas = (c: Ctx, dueDay: number) => ({ name: 'Gas', amountCents: 5_000, categoryId: c.food.id, dueDay, remindDaysBefore: 1 });

  it('"Ya lo pagué este mes" no marca otro pago que vence el mismo día', async () => {
    const c = await start();
    await c.app.fixedPayments.saveFixedPayment(c.ana, null, gas(c, 18), true);
    expect((await c.occurrences('Luz'))[0].paidDate).toBeNull();
    expect((await c.occurrences('Gas'))[0].paidDate).toBe('2026-12-16');
  });

  it('cambiar el día de un pago ya pagado este mes no lo cobra dos veces', async () => {
    const c = await start();
    await c.app.movements.payOccurrence(c.ana, (await c.occurrences('Luz'))[0], await c.payment('Luz'), 12_000, 'DEBITO');
    await c.app.fixedPayments.saveFixedPayment(c.ana, (await c.payment('Luz')).id, { ...(await c.payment('Luz')), dueDay: 28 });
    await c.app.budget.home(c.ana, c.profile);
    await c.app.onboarding.refreshReminders(c.ana);
    expect((await c.occurrences('Luz')).filter((o) => o.dueDate.startsWith('2026-12'))).toHaveLength(1);
  });

  it('un pago eliminado deja de aparecer por pagar, aunque estuviera vencido', async () => {
    const c = await start();
    c.app.setDay('2026-12-20');
    await c.app.budget.home(c.ana, c.profile);
    await c.app.fixedPayments.deactivateFixedPayment(c.ana, (await c.payment('Luz')).id);
    expect((await c.occurrences('Luz')).filter((o) => !o.paidDate)).toEqual([]);
  });

  it('cobrar el sueldo un día antes no vuelve a pedirlo', async () => {
    const c = await start();
    c.app.setDay('2026-12-29');
    await c.salary(300_000, '2026-12-29');
    c.app.setDay('2026-12-30');
    expect((await c.app.budget.home(c.ana, c.profile)).salaryDue).toBeNull();
  });

  it('un ingreso pequeño antes del día de cobro no se confunde con el sueldo', async () => {
    const c = await start();
    c.app.setDay('2026-12-29');
    await c.salary(2_000, '2026-12-29');
    c.app.setDay('2026-12-30');
    expect((await c.app.budget.home(c.ana, c.profile)).salaryDue).toMatchObject({ date: '2026-12-30' });
  });

  it('deshacer un eliminado que ya se purgó no marca el pago sin movimiento', async () => {
    const c = await start();
    const [light] = await c.occurrences('Luz');
    const paid = await c.app.movements.payOccurrence(c.ana, light, await c.payment('Luz'), 12_000, 'DEBITO');
    const gone = await c.app.movements.remove(c.ana, paid.id);
    c.app.setDay('2026-12-19');
    await c.app.movements.purgeDeleted();
    await c.app.movements.undoRemove(c.ana, gone).catch(() => undefined);
    expect((await c.occurrences('Luz'))[0].paidDate).toBeNull();
  });

  it('pagar con la categoría de otro usuario se rechaza', async () => {
    const c = await start();
    const beto = (await c.app.auth.register('beto', 'clave1234')).id;
    await c.app.onboarding.completeSetup(beto, draftA);
    const [foreign] = await c.app.categoryCatalog.listCategories(beto);
    const pay = c.app.movements.payOccurrence(c.ana, (await c.occurrences('Luz'))[0], { name: 'Luz', categoryId: foreign.id }, 12_000, 'DEBITO');
    await expect(pay).rejects.toMatchObject({ code: 'CATEGORIA_NO_DISPONIBLE' });
  });

  it('eliminar y editar a la vez no deja pagado con un movimiento eliminado', async () => {
    const c = await start();
    const paid = await c.app.movements.payOccurrence(c.ana, (await c.occurrences('Luz'))[0], await c.payment('Luz'), 12_000, 'DEBITO');
    await Promise.allSettled([c.app.movements.remove(c.ana, paid.id), c.app.movements.update(c.ana, paid.id, expense(9_000, c.food.id))]);
    const alive = await c.app.movements.get(c.ana, paid.id).then(() => true, () => false);
    expect((await c.occurrences('Luz'))[0].paidMovementId).toBe(alive ? paid.id : null);
  });
});

describe('metas', () => {
  it.each([[1, 100_000_000], [1, 10_000_000], [100, 100_000_000]])('aportar %i céntimos a una meta de %i no rompe la pantalla', async (cents, targetCents) => {
    const c = await start();
    await c.app.goals.save(c.ana, null, { name: 'Casa', targetCents });
    const [goal] = await c.app.goals.list(c.ana);
    await c.app.goals.contribute(c.ana, c.profile, goal.id, cents);
    const [after] = await c.app.goals.list(c.ana);
    if (after.estimate.kind === 'FECHA') expect(after.estimate.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('retirar del ahorro general no toca el dinero de una meta', async () => {
    const c = await start();
    await c.app.goals.save(c.ana, null, { name: 'Viaje', targetCents: 50_000 });
    await c.app.goals.contribute(c.ana, c.profile, (await c.app.goals.list(c.ana))[0].id, 10_000);
    await expect(c.app.savings.withdraw(c.ana, 10_000)).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
  });

  it('borrar un ingreso ya aportado se refleja como saldo negativo, no como dinero gastable', async () => {
    const c = await start();
    const income = await c.salary(500_000, '2026-12-16');
    await c.app.goals.save(c.ana, null, { name: 'Viaje', targetCents: 900_000 });
    const [goal] = await c.app.goals.list(c.ana);
    await c.app.goals.contribute(c.ana, c.profile, goal.id, await c.app.savings.spendable(c.ana, c.profile));
    await c.app.movements.remove(c.ana, income.id);
    expect(await c.app.savings.spendable(c.ana, c.profile)).toBe(-500_000);
    await expect(c.app.goals.contribute(c.ana, c.profile, goal.id, 1)).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
    c.app.setDay('2026-12-17');
    expect((await c.app.budget.home(c.ana, c.profile)).budget.budgetCents).toBe(0);
  });
});

describe('tiempo', () => {
  const confirmDays = async (c: Ctx, month: string, from: number, to: number) => {
    for (let d = from; d <= to; d++) {
      c.app.setDay(`${month}-${String(d).padStart(2, '0')}`);
      await c.app.streaks.confirmNoSpendToday(c.ana);
    }
  };

  it('adelantar la fecha del teléfono y corregirla no arruina la racha para siempre', async () => {
    const c = await start();
    c.app.setDay('2027-06-10');
    await c.app.streaks.summary(c.ana, c.profile);
    await confirmDays(c, '2026-12', 16, 31);
    await confirmDays(c, '2027-01', 1, 31);
    c.app.setDay('2027-02-01');
    expect((await c.app.streaks.summary(c.ana, c.profile)).current).toBe(47);
  });

  it('un presupuesto calculado con el reloj adelantado no queda fijo para cuando llegue ese día', async () => {
    const c = await start();
    c.app.setDay('2027-01-20');
    const wrong = (await c.app.budget.home(c.ana, c.profile)).budget.budgetCents;
    c.app.setDay('2026-12-16');
    await c.app.movements.add(c.ana, expense(60_000, c.food.id));
    await c.app.budget.home(c.ana, c.profile);
    c.app.setDay('2027-01-20');
    expect((await c.app.budget.home(c.ana, c.profile)).budget.budgetCents).not.toBe(wrong);
  });

  it('retroceder la fecha no rescata días perdidos', async () => {
    const c = await start();
    c.app.setDay('2026-12-25');
    await c.app.budget.home(c.ana, c.profile);
    const before = (await c.app.streaks.summary(c.ana, c.profile)).current;
    await confirmDays(c, '2026-12', 16, 24).catch(() => undefined);
    c.app.setDay('2026-12-25');
    expect((await c.app.streaks.summary(c.ana, c.profile)).current).toBe(before);
  });

  it('29 de febrero, fin de año y sueldo a fin de mes', async () => {
    const c = await start();
    for (const day of ['2026-12-31', '2027-01-01', '2027-02-28', '2028-02-28', '2028-02-29', '2028-03-01']) {
      c.app.setDay(day);
      const home = await c.app.budget.home(c.ana, c.profile);
      expectFinite(home);
      expect(home.budget.daysToCover).toBeGreaterThan(0);
      expect(home.budget.daysToCover).toBeLessThanOrEqual(32);
    }
  });

  it('editar un día pasado del mes recalcula la racha', async () => {
    const c = await start();
    const m = await c.app.movements.add(c.ana, expense(100, c.food.id));
    c.app.setDay('2026-12-17');
    expect((await c.app.streaks.summary(c.ana, c.profile)).thisMonth[0].outcome).toBe('CUMPLIDO');
    await c.app.movements.update(c.ana, m.id, expense(900_000, c.food.id, '2026-12-16'));
    expect((await c.app.streaks.summary(c.ana, c.profile)).thisMonth[0].outcome).toBe('EXCEDIDO');
  });
});

describe('sin datos todavía', () => {
  const variable: SetupDraft = {
    incomeType: 'VARIABLE',
    variableIncome: { availableCents: 0, nextEstimatedDate: null, referenceMonthlyCents: null, savingsPercent: 0 },
    cushionCents: 0,
    fixedPayments: [],
    categoryEstimates: {},
  };
  const fixed: SetupDraft = { ...draftA, openingBalanceCents: 0, cushionCents: 0, fixedPayments: [], categoryEstimates: {}, savings: { mode: 'PORCENTAJE', value: 0 } };
  it.each([
    ['ingreso fijo, gastos fijos', { ...fixed, expenseStyle: 'FIJOS' }],
    ['ingreso fijo, gastos fluctuantes', { ...fixed, expenseStyle: 'FLUCTUANTES' }],
    ['ingreso variable, gastos fijos', { ...variable, expenseStyle: 'FIJOS' }],
    ['ingreso variable, gastos fluctuantes', { ...variable, expenseStyle: 'FLUCTUANTES' }],
  ] as [string, SetupDraft][])('%s: todo en cero funciona y las cuentas cuadran', async (_name, draft) => {
    const app = setupApp();
    const { id } = await app.auth.register('rita', 'clave1234');
    const profile = await app.onboarding.completeSetup(id, draft);
    const openEverything = async () => {
      expectFinite([
        await app.budget.home(id, profile),
        await app.budget.canIAfford(id, profile, 100),
        await app.streaks.summary(id, profile),
        await app.insights.thisWeek(id),
        await app.goals.list(id),
        await app.inbox.list(id, profile),
      ]);
      await app.backup.shareBackup(id);
    };
    await openEverything();
    const [cat] = await app.categoryCatalog.listCategories(id);
    let balance = profile.openingBalanceCents;
    for (let d = 16; d <= 31; d++) {
      const day = `2026-12-${d}`;
      app.setDay(day);
      if (d % 5 === 0) {
        await app.movements.add(id, { ...expense(33_333, 0, day), type: 'INGRESO', categoryId: null, necessity: null });
        balance += 33_333;
      }
      await app.movements.add(id, expense(101 * d + 1, cat.id, day));
      balance -= 101 * d + 1;
      const home = await app.budget.home(id, profile);
      expect(home.balanceCents).toBe(balance);
      expect(home.budget.budgetCents * home.budget.daysToCover).toBeLessThanOrEqual(Math.max(0, home.budget.freeCents));
    }
    await openEverything();
  });

  it('sin perfil no se exporta, y la configuración a medias se retoma', async () => {
    const app = setupApp();
    const { id } = await app.auth.register('rita', 'clave1234');
    await expect(app.backup.shareBackup(id)).rejects.toMatchObject({ code: 'RESPALDO_NO_EXPORTABLE' });
    await app.onboarding.saveDraft(id, 'PAGOS_FIJOS', { incomeType: 'FIJO' });
    expect(await app.onboarding.getDraft(id)).toMatchObject({ step: 'PAGOS_FIJOS' });
    expect((await app.onboarding.state(id)).profile).toBeNull();
  });
});

describe('respaldo editado a mano', () => {
  const closure = { month: '2026-11', dailyStreakEnd: 7, dailyBestEnd: 7, savingsOutcome: null, monthlyStreakEnd: 0, monthlyBestEnd: 0, closedAt: 1 };
  const schedule = (b: any, frequency: string, payDays: number[], anchorDate: string) => {
    b.profile.fixedIncome.schedule = { frequency, payDays, anchorDate };
  };
  const expectRejected = async (edit: (b: any) => void) => {
    const c = await forge(edit);
    await expect(c.restore()).rejects.toMatchObject({ code: 'RESPALDO_INVALIDO' });
    expect((await c.app.backup.build(c.ana)).movements).toHaveLength(2);
  };
  const bad: [string, (b: any) => void][] = [
    ['inicio en el año 1900', (b) => { b.profile.openingDate = '1900-01-01'; }],
    ['inicio en el futuro', (b) => { b.profile.openingDate = '2090-01-01'; }],
    ['cobro semanal en el año 2200', (b) => schedule(b, 'SEMANAL', [], '2200-01-01')],
    ['cobro quincenal 15 y 15', (b) => schedule(b, 'QUINCENAL', [15, 15], '2026-12-15')],
    ['movimiento en el futuro', (b) => { b.movements[0].date = '2090-12-31'; }],
    ['mes cerrado en el futuro', (b) => { b.monthClosures = [{ ...closure, month: '2090-12' }]; }],
    ['racha de 9999 días', (b) => { b.monthClosures = [{ ...closure, dailyStreakEnd: 9_999, dailyBestEnd: 9_999 }]; }],
    ['ninguna categoría activa', (b) => b.categories.forEach((x: any) => { x.archived = true; })],
    ['meta con ahorro negativo', (b) => { b.savingsEntries.push({ date: '2026-12-16', amountCents: -900_000, goalId: b.goals[0].id, createdAt: 1 }); }],
    ['pago fijo pagado con un ingreso', (b) => { Object.assign(b.movements.find((m: any) => m.fixedOccurrenceId !== null), { type: 'INGRESO', categoryId: null, necessity: null }); }],
    ['vencimiento pendiente con su gasto hecho', (b) => b.fixedOccurrences.forEach((o: any) => Object.assign(o, { paidMovementId: null, paidDate: null }))],
    ['vencimiento pagado con otro gasto', (b) => { b.fixedOccurrences.find((o: any) => o.paidMovementId !== null).paidMovementId = b.movements.find((m: any) => m.fixedOccurrenceId === null).id; }],
  ];
  it.each(bad)('rechaza: %s', async (_name, edit) => expectRejected(edit));

  const malformed: typeof bad = [
    ['campo de más', (b) => { b.usuario = 'ana'; }],
    ['campo de menos', (b) => { delete b.goals; }],
    ['monto no entero', (b) => { b.movements[0].amountCents = 1.5; }],
  ];
  it.each(malformed)('rechaza: %s', async (_name, edit) => expectRejected(edit));

  it('archivos que no son un respaldo', async () => {
    const c = await start();
    const text = JSON.stringify(await c.app.backup.build(c.ana));
    const files = ['', ' ', 'null', '[]', '{}', text.slice(0, -20), text.replace('"version":1', '"version":2'), text.replace('{', '{"__proto__":{"admin":true},'), '['.repeat(1_000) + ']'.repeat(1_000)];
    for (const file of files) await expect(c.app.backup.restore(c.ana, file)).rejects.toMatchObject({ code: 'RESPALDO_INVALIDO' });
    expect(({} as Record<string, unknown>).admin).toBeUndefined();
  });

  it('un respaldo de la versión anterior de la base se restaura', async () => {
    const c = await start();
    const old = { ...(await c.app.backup.build(c.ana)), schemaVersion: 4 };
    await expect(c.app.backup.restore(c.ana, JSON.stringify(old))).resolves.toMatchObject({ openingDate: c.profile.openingDate });
  });

  it('un respaldo hecho con el reloj adelantado se restaura al corregirlo, sin sus meses cerrados', async () => {
    const c = await start();
    c.app.setDay('2027-02-20');
    await c.app.streaks.summary(c.ana, c.profile);
    const backup = await c.app.backup.build(c.ana);
    expect(backup.monthClosures.length).toBeGreaterThan(0);
    c.app.setDay('2026-12-16');
    await c.app.backup.restore(c.ana, JSON.stringify(backup));
    expect((await c.app.streaks.summary(c.ana, c.profile)).monthly.lastMonth).toBeNull();
  });

  it('10 000 movimientos van y vuelven; restaurar dos veces a la vez no duplica', async () => {
    const c = await start();
    await c.app.db.execAsync(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10000)
      INSERT INTO movements (user_id, type, amount_cents, local_date, category_id, payment_method, necessity, created_at)
      SELECT ${c.ana}, 'GASTO', i, '2026-12-16', ${c.food.id}, 'EFECTIVO', 'NECESARIO', i FROM n`);
    const text = JSON.stringify(await c.app.backup.build(c.ana));
    await Promise.all([c.app.backup.restore(c.ana, text), c.app.backup.restore(c.ana, text)]);
    expect((await c.app.movements.monthTotals(c.ana, '2026-12')).expenseCents).toBe((10_000 * 10_001) / 2);
  }, 60_000);
});

describe('cuentas y guardado', () => {
  it('registrar dos veces el mismo usuario a la vez da un mensaje claro', async () => {
    const app = setupApp();
    const r = await Promise.allSettled([app.auth.register('eva', 'clave1234'), app.auth.register('EVA ', 'clave1234')]);
    expect(r.flatMap((x) => (x.status === 'rejected' ? [x.reason.code] : []))).toEqual(['USUARIO_EXISTE']);
  });

  it('un guardado que falla no borra otro que sí se confirmó', async () => {
    const lost: number[] = [];
    for (let delay = 0; delay < 25; delay++) {
      const c = await start();
      const [light] = await c.occurrences('Luz');
      const payment = await c.payment('Luz');
      const pay = () => c.app.movements.payOccurrence(c.ana, light, payment, 12_000, 'DEBITO');
      await pay();
      const failing = pay().catch(() => undefined);
      for (let i = 0; i < delay; i++) await Promise.resolve();
      await c.app.goals.save(c.ana, null, { name: 'Viaje', targetCents: 500 });
      await failing;
      if ((await c.app.goals.list(c.ana)).length === 0) lost.push(delay);
    }
    expect(lost).toEqual([]);
  });

  it('textos raros se guardan tal cual', async () => {
    const c = await start();
    for (const description of ["'; DROP TABLE movements;--", '<b>hola</b>', '🧾'.repeat(20), 'a\nb', '"comillas"']) {
      const m = await c.app.movements.add(c.ana, { ...expense(100, c.food.id), description });
      expect((await c.app.movements.get(c.ana, m.id)).description).toBe(description);
    }
  });
});

it('actualizar quita solo el vencimiento pendiente repetido en un mes ya pagado', () => {
  const db = new DatabaseSync(':memory:');
  MIGRATIONS.slice(0, 4).forEach((m) => db.exec(m));
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec(`INSERT INTO fixed_occurrences (id, user_id, fixed_payment_id, due_date, amount_cents, paid_date) VALUES
    (1, 1, 1, '2026-12-05', 100, '2026-12-05'), (2, 1, 1, '2026-12-20', 100, NULL),
    (3, 1, 1, '2027-01-20', 100, NULL), (4, 1, 2, '2026-12-20', 100, NULL)`);
  MIGRATIONS.slice(4).forEach((m) => db.exec(m));
  expect(db.prepare('SELECT id FROM fixed_occurrences ORDER BY id').all().map((r) => r.id)).toEqual([1, 3, 4]);
});

it('actualizar desde la primera versión conserva los datos', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(MIGRATIONS[0]);
  db.exec(`INSERT INTO users VALUES (1, 'ana', 'h', 's', 1, 'a', 1);
    INSERT INTO categories (id, user_id, name, icon) VALUES (1, 1, 'Comida', 'x');
    INSERT INTO fixed_payments (id, user_id, name, amount_cents, category_id, due_day, start_month) VALUES (1, 1, 'Luz', 500, 1, 5, '2026-01');
    INSERT INTO fixed_occurrences (id, user_id, fixed_payment_id, due_date, amount_cents) VALUES (7, 1, 1, '2026-01-05', 500), (8, 1, 1, '2026-02-05', 0);
    INSERT INTO movements (id, user_id, type, amount_cents, local_date, category_id, payment_method, fixed_occurrence_id, created_at) VALUES (3, 1, 'GASTO', 500, '2026-01-05', 1, 'EFECTIVO', 7, 1);
    INSERT INTO savings_entries (user_id, local_date, amount_cents, created_at) VALUES (1, '2026-01-06', 900, 1);`);
  MIGRATIONS.slice(1).forEach((m) => db.exec(m));
  const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  expect(['users', 'categories', 'fixed_payments', 'fixed_occurrences', 'movements', 'savings_entries'].map(count)).toEqual([1, 1, 1, 2, 1, 1]);
  expect(db.prepare('SELECT amount_cents AS cents FROM fixed_occurrences ORDER BY id').all().map((r) => (r as { cents: number }).cents)).toEqual([500, 500]);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});
