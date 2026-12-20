/** Ningún camino guarda datos inválidos: casos de uso y SQLite reales. */
import { DatabaseSync } from 'node:sqlite';
import type { Backup } from '@/app/features/backup/domain/backup-format';
import { validateStep } from '@/app/features/onboarding/domain/setup-draft';
import { MIGRATIONS } from '@/app/shared/data/sqlite/migrations';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const start = async () => {
  const app = setupApp();
  const { id } = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(id, draftA);
  const [food] = await app.categoryCatalog.listCategories(id);
  const items = async () => (await app.movements.page(id, { month: '2026-12', limit: 2_000 })).items;
  return { app, id, profile, food, items };
};

const BAD: [number, string][] = [
  [-500, 'MONTO_INVALIDO'],
  [-1, 'MONTO_INVALIDO'],
  [0, 'MONTO_INVALIDO'],
  [5.5, 'MONTO_INVALIDO'],
  [NaN, 'MONTO_INVALIDO'],
  [Infinity, 'MONTO_MUY_ALTO'],
  [100_000_001, 'MONTO_MUY_ALTO'],
];

describe.each(BAD)('monto de %d céntimos', (cents, code) => {
  it('no se registra como gasto ni ingreso, ni al editar', async () => {
    const { app, id, food, items } = await start();
    const income = { ...expense(cents, food.id), type: 'INGRESO' as const, categoryId: null, necessity: null };
    await expect(app.movements.add(id, expense(cents, food.id))).rejects.toMatchObject({ code });
    await expect(app.movements.add(id, income)).rejects.toMatchObject({ code });
    expect(await items()).toEqual([]);

    const saved = await app.movements.add(id, expense(1_000, food.id));
    await expect(app.movements.update(id, saved.id, expense(cents, food.id))).rejects.toMatchObject({ code });
    expect((await items()).map((m) => m.amountCents)).toEqual([1_000]);
  });

  it('no se usa en metas, ahorro, pagos fijos ni simulaciones', async () => {
    const { app, id, profile, food } = await start();
    await app.goals.save(id, null, { name: 'Laptop', targetCents: 50_000 });
    const [goal] = await app.goals.list(id);
    const occ = (await app.fixedPayments.upcomingOccurrences(id)).find((o) => !o.paidDate)!;
    const fixed = { name: 'Gas', amountCents: cents, categoryId: food.id, dueDay: 5, remindDaysBefore: 1 };
    const attempts = [
      () => app.goals.save(id, null, { name: 'Otra', targetCents: cents }),
      () => app.goals.save(id, goal.id, { name: 'Laptop', targetCents: cents }),
      () => app.goals.contribute(id, profile, goal.id, cents),
      () => app.goals.withdraw(id, goal.id, cents),
      () => app.savings.setAside(id, profile, cents),
      () => app.savings.withdraw(id, cents),
      () => app.fixedPayments.saveFixedPayment(id, null, fixed),
      () => app.movements.payOccurrence(id, occ, { categoryId: food.id, name: 'Luz' }, cents, 'EFECTIVO'),
      () => app.budget.canIAfford(id, profile, cents),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ code });
    expect((await app.goals.list(id)).map((g) => [g.targetCents, g.savedCents])).toEqual([[50_000, 0]]);
  });

  it('no pasa como sueldo, colchón, meta de ahorro ni presupuesto', async () => {
    const { app, id, profile, food } = await start();
    const day = '2026-12-16';
    expect(validateStep('INGRESO_FIJO', { ...draftA, fixedIncome: { ...draftA.fixedIncome, amountCents: cents } }, day)).toEqual({ monto: code });
    await expect(
      app.onboarding.changeProfile(id, profile, { ...draftA, fixedIncome: { ...draftA.fixedIncome, amountCents: cents } }),
    ).rejects.toMatchObject({ code });
    if (cents === 0) return; // 0 sí vale como colchón, ahorro o "sin límite"
    expect(validateStep('COLCHON', { cushionCents: cents }, day)).toEqual({ colchon: code });
    expect(validateStep('META', { ...draftA, savings: { mode: 'MONTO', value: cents } }, day)).toEqual({ meta: code });
    expect(validateStep('ESTIMADOS', { cushionCents: 0, categoryEstimates: { Comida: cents } }, day)).toEqual({ estimados: code });
    await expect(app.categoryCatalog.saveCategory(id, food.id, { ...food, monthlyBudgetCents: cents })).rejects.toMatchObject({ code });
  });
});

describe('SQLite', () => {
  it.each(['movements', 'fixed_payments', 'fixed_occurrences', 'goals'])('%s no admite montos menores que 1', async (table) => {
    const { app, id, food } = await start();
    await app.movements.add(id, expense(1_000, food.id));
    await app.goals.save(id, null, { name: 'Laptop', targetCents: 50_000 });
    await app.fixedPayments.upcomingOccurrences(id);
    const column = table === 'goals' ? 'target_cents' : 'amount_cents';
    for (const bad of [-1, 0]) await expect(app.db.runAsync(`UPDATE ${table} SET ${column} = ?`, bad)).rejects.toThrow(/CHECK/);
  });

  it('la migración 004 conserva todas las filas y repara las inválidas', () => {
    const raw = new DatabaseSync(':memory:');
    raw.exec('PRAGMA foreign_keys = ON');
    MIGRATIONS.slice(0, 3).forEach((m) => raw.exec(m));
    raw.exec(`
      INSERT INTO users VALUES (1, 'ana', 'h', 's', 1, 'a', 0);
      INSERT INTO categories (id, user_id, name, icon) VALUES (1, 1, 'Comida', 'x');
      INSERT INTO fixed_payments (id, user_id, name, amount_cents, category_id, due_day, start_month) VALUES (7, 1, 'Luz', 1200, 1, 5, '2026-12');
      INSERT INTO fixed_occurrences VALUES (3, 1, 7, '2026-12-05', 900, 44, '2026-12-05'), (9, 1, 7, '2027-01-05', -900, NULL, NULL);
      INSERT INTO goals VALUES (2, 1, 'Viaje', 5000, '2026-12-01', NULL), (4, 1, 'Mala', -300, '2026-12-01', 99), (5, 1, 'Cero', 0, '2026-12-01', NULL), (6, 1, 'Media', 10.5, '2026-12-01', NULL);
    `);
    raw.exec('BEGIN');
    raw.exec(MIGRATIONS[3]);
    raw.exec('COMMIT');
    const all = (sql: string) => raw.prepare(sql).all().map((r) => Object.values(r as object));
    expect(all('SELECT * FROM fixed_occurrences ORDER BY id')).toEqual([
      [3, 1, 7, '2026-12-05', 900, 44, '2026-12-05'],
      [9, 1, 7, '2027-01-05', 1200, null, null],
    ]);
    expect(all('SELECT id, name, target_cents, archived_at FROM goals ORDER BY id')).toEqual([
      [2, 'Viaje', 5000, null],
      [4, 'Mala', 300, 99],
      [5, 'Cero', 1, null],
      [6, 'Media', 10, null],
    ]);
    expect(all("SELECT name FROM sqlite_master WHERE name IN ('ix_occ_due', 'ix_goals_user') ORDER BY name")).toEqual([['ix_goals_user'], ['ix_occ_due']]);
    expect(all('PRAGMA foreign_key_check')).toEqual([]);
  });
});

it('muchos movimientos con céntimos suman exacto', async () => {
  const { app, id, profile, food, items } = await start();
  for (let i = 0; i < 1_000; i += 1) await app.movements.add(id, expense(i % 2 ? 10 : 29, food.id));
  expect(await items()).toHaveLength(1_000);
  const home = await app.budget.home(id, profile);
  expect(home.spentTodayCents).toBe(19_500);
  expect(home.balanceCents).toBe(190_000 - 19_500);
  expect(home.remainingCents).toBe(home.budget.budgetCents - 19_500);
  expect(home.budget.budgetCents * home.budget.daysToCover).toBeLessThanOrEqual(home.budget.freeCents);
});

describe('mensajes', () => {
  it('pedir más de lo que hay no dice "ingresa un monto mayor a 0"', async () => {
    const { app, id, profile } = await start();
    await app.goals.save(id, null, { name: 'Laptop', targetCents: 50_000 });
    const [goal] = await app.goals.list(id);
    await expect(app.goals.withdraw(id, goal.id, 100)).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
    await expect(app.savings.withdraw(id, 100)).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
    await expect(app.savings.setAside(id, profile, 90_000_000)).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
  });
});

describe('respaldo', () => {
  it.each([-100, 0, 10.5, '100', null])('con un monto %j se rechaza con un mensaje entendible', async (amountCents) => {
    const { app, id, food } = await start();
    await app.movements.add(id, expense(1_000, food.id));
    const b = await app.backup.build(id);
    const bad = { ...b, movements: b.movements.map((m) => ({ ...m, amountCents })) };
    const error: unknown = await app.backup.restore(id, JSON.stringify(bad)).catch((e: unknown) => e);
    expect(describeError(error)).toBe('Ese archivo no es un respaldo válido. Detalle: movements.0.amountCents: monto inválido.');
  });

  it.each(['', '   ', 'null', '[]', '{}', '{"format":"dailywise-respaldo"'])('archivo %j se rechaza', async (text) => {
    const { app, id } = await start();
    await expect(app.backup.restore(id, text)).rejects.toMatchObject({ code: 'RESPALDO_INVALIDO' });
  });

  it('uno anterior con un monto sobre el tope nuevo se sigue restaurando', async () => {
    const { app, id, food } = await start();
    await app.movements.add(id, expense(1_000, food.id));
    const b: Backup = await app.backup.build(id);
    const old = { ...b, schemaVersion: 3, movements: b.movements.map((m) => ({ ...m, amountCents: 500_000_000 })) };
    await expect(app.backup.restore(id, JSON.stringify(old))).resolves.toBeTruthy();
  });

  it('todo lo que acepta la configuración inicial se puede respaldar', async () => {
    const app = setupApp();
    const { id } = await app.auth.register('rita', 'clave1234');
    const long = { ...draftA, fixedPayments: [{ ...draftA.fixedPayments![0], name: 'x'.repeat(41) }] };
    await expect(app.onboarding.completeSetup(id, long)).rejects.toMatchObject({ code: 'TEXTO_MUY_LARGO' });
    const far = { ...draftA, fixedIncome: { amountCents: 70_000, frequency: 'SEMANAL' as const, payDays: [], nextPayDate: '2029-12-18' } };
    await expect(app.onboarding.completeSetup(id, far)).rejects.toMatchObject({ code: 'FECHA_LEJANA' });
    const limit = { ...far, fixedIncome: { ...far.fixedIncome, nextPayDate: '2027-12-16' } };
    const profile = await app.onboarding.completeSetup(id, limit);
    await app.budget.home(id, profile);
    await expect(app.backup.shareBackup(id)).resolves.toBeUndefined();
  });
});

describe('fechas de un movimiento', () => {
  it.each([
    ['2026-12-17', 'FECHA_FUTURA'],
    ['9999-12-31', 'FECHA_FUTURA'],
    ['1999-12-31', 'FECHA_ANTIGUA'],
    ['1026-12-16', 'FECHA_ANTIGUA'],
    ['2025-02-29', 'FECHA_INVALIDA'],
    ['2026-13-01', 'FECHA_INVALIDA'],
    ['16/12/2026', 'FECHA_INVALIDA'],
    ['', 'FECHA_INVALIDA'],
  ])('%j → %s', async (date, code) => {
    const { app, id, food } = await start();
    await expect(app.movements.add(id, expense(100, food.id, date))).rejects.toMatchObject({ code, field: 'fecha' });
  });

  it.each(['2000-01-01', '2024-02-29', '2026-12-16'])('%s es válida', async (date) => {
    const { app, id, food } = await start();
    await expect(app.movements.add(id, expense(100, food.id, date))).resolves.toMatchObject({ date });
  });
});

it('meta de ahorro: no puede superar el ingreso mensual ni salir de 0 a 90 %', () => {
  const meta = (savings: { mode: 'PORCENTAJE' | 'MONTO'; value: number }) => validateStep('META', { ...draftA, savings }, '2026-12-16');
  expect(meta({ mode: 'MONTO', value: 300_000 })).toEqual({});
  expect(meta({ mode: 'MONTO', value: 300_001 })).toEqual({ meta: 'AHORRO_MAYOR_INGRESO' });
  expect(meta({ mode: 'PORCENTAJE', value: 9_000 })).toEqual({});
  for (const value of [-100, 9_001, 15_000, NaN]) expect(meta({ mode: 'PORCENTAJE', value })).toEqual({ meta: 'PORCENTAJE_INVALIDO' });
});

it('los textos se guardan tal cual: las consultas van parametrizadas', async () => {
  const { app, id, food, items } = await start();
  const evil = `'); DROP TABLE movements;-- "ñ" 🍕`;
  await app.movements.add(id, { ...expense(100, food.id), description: evil, notes: '   ' });
  await app.goals.save(id, null, { name: "x' OR '1'='1", targetCents: 100 });
  expect((await items())[0]).toMatchObject({ description: evil, notes: '' });
  await expect(app.auth.login("ana' OR '1'='1", 'x')).rejects.toMatchObject({ code: 'CREDENCIALES_INVALIDAS' });
  await expect(app.movements.add(id, { ...expense(100, food.id), description: 'x'.repeat(81) })).rejects.toMatchObject({ code: 'TEXTO_MUY_LARGO' });
});

it('registro: usuario duplicado (con espacios o mayúsculas) y contraseñas débiles', async () => {
  const { app } = await start();
  await expect(app.auth.register('  ANA ', 'clave1234')).rejects.toMatchObject({ code: 'USUARIO_EXISTE' });
  await expect(app.auth.login(' Ana ', 'clave1234')).resolves.toMatchObject({ username: 'ana' });
  for (const weak of ['', '        ', '12345678', 'abcdefgh', 'abc123']) {
    await expect(app.auth.register('beto', weak)).rejects.toMatchObject({ code: 'CONTRASENA_DEBIL' });
  }
});
