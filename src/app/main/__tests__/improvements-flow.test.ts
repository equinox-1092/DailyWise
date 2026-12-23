/** Búsqueda, repetir, aviso de respaldo, metas con fecha, tendencia mensual y pagos no mensuales, contra SQLite real. */
import { nextDueDate } from '@/app/features/fixed-payments/domain/fixed-payment';
import { movementSearch } from '@/app/features/movements/domain/movement-search';
import { draftA, expense, limaNoon, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const start = async () => {
  const app = setupApp();
  const { id } = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(id, draftA);
  const categories = await app.categoryCatalog.listCategories(id);
  return { app, id, profile, categories, food: categories[0] };
};

describe('buscar movimientos', () => {
  it('por texto sin tildes ni mayúsculas, por notas, por categoría y por monto, en cualquier mes', async () => {
    const { app, id, categories } = await start();
    const [food, other] = categories;
    const add = (cents: number, description: string, extra = {}) => app.movements.add(id, { ...expense(cents, food.id), description, ...extra });
    await add(1_250, 'ÑOQUIS del Café', { date: '2026-10-02' });
    await add(1_299, 'Pan', { notes: 'para el camión' });
    await add(5_000, '100% jugo', { categoryId: other.id });
    const find = async (input: string, type?: 'INGRESO') =>
      (await app.movements.page(id, { search: movementSearch(input, categories)!, type, after: null, limit: 50 })).items.map((m) => m.description).sort();

    expect(await find('noquis')).toEqual(['ÑOQUIS del Café']);
    expect(await find(' CAFÉ ')).toEqual(['ÑOQUIS del Café']);
    expect(await find('camion')).toEqual(['Pan']);
    expect(await find(other.name.toUpperCase())).toEqual(['100% jugo']);
    expect(await find('12')).toEqual(['Pan', 'ÑOQUIS del Café']);
    expect(await find('12.5')).toEqual(['ÑOQUIS del Café']);
    expect(await find('12.50')).toEqual(['ÑOQUIS del Café']);
    expect(await find('12.51')).toEqual([]);
    expect(await find('%')).toEqual(['100% jugo']); // no es un comodín
    expect(await find('pan', 'INGRESO')).toEqual([]);
    expect(movementSearch('   ', categories)).toBeNull();
  });
});

describe('repetir un movimiento', () => {
  it('lo copia con fecha de hoy; el mismo intento no lo duplica', async () => {
    const { app, id, food } = await start();
    const original = await app.movements.add(id, { ...expense(1_800, food.id), description: 'Menú', notes: 'con jugo' });
    app.setDay('2026-12-20');
    const copy = await app.movements.repeat(id, original.id, 'intento-1');
    expect(copy).toMatchObject({ amountCents: 1_800, description: 'Menú', notes: 'con jugo', date: '2026-12-20' });
    expect((await app.movements.repeat(id, original.id, 'intento-1')).id).toBe(copy.id);
    expect((await app.movements.page(id, { month: '2026-12', after: null, limit: 50 })).items).toHaveLength(2);
  });

  it('no repite un pago fijo ni un movimiento ajeno', async () => {
    const { app, id, profile, food } = await start();
    await app.budget.home(id, profile);
    const luz = (await app.fixedPayments.listFixedPayments(id)).find((p) => p.name === 'Luz')!;
    const due = (await app.fixedPayments.upcomingOccurrences(id)).find((o) => o.fixedPaymentId === luz.id)!;
    await app.movements.payOccurrence(id, due, luz, 12_000, 'EFECTIVO');
    const [paid] = (await app.movements.page(id, { month: '2026-12', after: null, limit: 1 })).items;
    await expect(app.movements.repeat(id, paid.id, 'a')).rejects.toMatchObject({ code: 'OPCION_INVALIDA' });
    const mine = await app.movements.add(id, expense(500, food.id));
    const other = await app.auth.register('beto', 'clave1234');
    await expect(app.movements.repeat(other.id, mine.id, 'b')).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });
  });
});

describe('aviso de respaldo', () => {
  it('programa el próximo a los 30 días, y se corre al crear uno', async () => {
    const { app, id } = await start();
    const dates = async () => {
      await app.onboarding.refreshReminders(id);
      return app.reminders.at(-1)!.filter((r) => r.key.startsWith('respaldo')).map((r) => [r.date, r.title]);
    };
    expect(await dates()).toEqual([]); // apagado en Recordatorios
    app.choices.respaldo = true;
    expect((await dates())[0]).toEqual(['2027-01-15', '30 días sin respaldo']);
    app.setDay('2027-02-20');
    expect((await dates())[1]).toEqual(['2027-03-16', '90 días sin respaldo']);
    app.lastBackup.set(id, limaNoon('2027-02-20'));
    expect((await dates())[0]).toEqual(['2027-03-22', '30 días sin respaldo']);
  });

  it('la bandeja también avisa a quien nunca creó uno', async () => {
    const { app, id, profile } = await start();
    app.setDay('2026-12-23');
    expect((await app.inbox.list(id, profile)).map((n) => n.key)).toContain('respaldo-0');
  });
});

describe('metas con fecha límite', () => {
  it('dice cuánto apartar por semana y valida la fecha', async () => {
    const { app, id, profile } = await start();
    await app.goals.save(id, null, { name: 'Laptop', targetCents: 100_000, deadline: '2027-01-13' });
    const [laptop] = await app.goals.list(id);
    expect(laptop.plan).toEqual({ kind: 'POR_SEMANA', cents: 25_000 }); // 28 días
    await app.goals.contribute(id, profile, laptop.id, 10_000);
    expect((await app.goals.list(id))[0].plan).toEqual({ kind: 'POR_SEMANA', cents: 22_500 });
    await expect(app.goals.save(id, null, { name: 'Hoy', targetCents: 100, deadline: '2026-12-16' })).rejects.toMatchObject({ code: 'FECHA_PASADA' });
    await expect(app.goals.save(id, null, { name: 'Mal', targetCents: 100, deadline: '2027-02-30' })).rejects.toMatchObject({ code: 'FECHA_INVALIDA' });

    // Vencida: se puede cambiar el nombre sin tocar la fecha.
    app.setDay('2027-01-14');
    await app.goals.save(id, laptop.id, { name: 'Laptop nueva', targetCents: 100_000, deadline: '2027-01-13' });
    expect((await app.goals.list(id))[0]).toMatchObject({ name: 'Laptop nueva', plan: { kind: 'VENCIDA' } });
    await app.goals.save(id, laptop.id, { name: 'Laptop', targetCents: 100_000, deadline: null });
    expect((await app.goals.list(id))[0].plan).toBeNull();
  });
});

describe('tendencia mensual', () => {
  it('seis meses con ceros; el mes en curso se compara hasta el mismo día', async () => {
    const { app, id, food } = await start();
    await app.movements.add(id, expense(2_000, food.id, '2026-11-10'));
    await app.movements.add(id, expense(7_000, food.id, '2026-11-20'));
    await app.movements.add(id, expense(3_000, food.id, '2026-12-05'));
    const now = await app.insights.monthTrend(id, '2026-12');
    expect(now.months.map((m) => [m.month, m.expenseCents])).toEqual([
      ['2026-07', 0], ['2026-08', 0], ['2026-09', 0], ['2026-10', 0], ['2026-11', 9_000], ['2026-12', 3_000],
    ]);
    expect(now).toMatchObject({ previousCents: 2_000, partial: true });
    app.setDay('2027-01-05');
    expect(await app.insights.monthTrend(id, '2026-12')).toMatchObject({ previousCents: 9_000, partial: false });
  });
});

describe('pagos fijos semanales, anuales y con fin', () => {
  const base = { amountCents: 5_000, dueDay: 1, remindDaysBefore: 1 };
  const setup = async () => {
    const c = await start();
    const dues = async (name: string) => {
      await c.app.budget.home(c.id, c.profile);
      await c.app.onboarding.refreshReminders(c.id);
      return (await c.app.fixedPayments.upcomingOccurrences(c.id)).filter((o) => o.name === name);
    };
    const payment = async (name: string) => (await c.app.fixedPayments.listFixedPayments(c.id)).find((p) => p.name === name)!;
    return { ...c, dues, payment, draft: { ...base, categoryId: c.food.id } };
  };

  it('semanal: vence cada 7 días hasta su fin', async () => {
    const { app, id, dues, payment, draft } = await setup();
    await app.fixedPayments.saveFixedPayment(id, null, { ...draft, name: 'Clase', frequency: 'SEMANAL', anchorDate: '2026-12-18', endDate: '2027-01-05' });
    expect((await dues('Clase')).map((o) => o.dueDate)).toEqual(['2026-12-18', '2026-12-25', '2027-01-01']);
    expect(nextDueDate(await payment('Clase'), '2027-01-02')).toBeNull();
  });

  it('semanal: cambiar el día no vuelve a cobrar la semana ya pagada', async () => {
    const { app, id, dues, payment, draft } = await setup();
    const clase = { ...draft, name: 'Clase', frequency: 'SEMANAL' as const, endDate: '2026-12-31' };
    await app.fixedPayments.saveFixedPayment(id, null, { ...clase, anchorDate: '2026-12-16' });
    await app.fixedPayments.markOccurrenceSettled(id, (await dues('Clase'))[0].id);
    await app.fixedPayments.saveFixedPayment(id, (await payment('Clase')).id, { ...clase, anchorDate: '2026-12-18' });
    expect((await dues('Clase')).map((o) => [o.dueDate, o.paidDate !== null])).toEqual([['2026-12-16', true], ['2026-12-25', false]]);
  });

  it('anual: una vez al año; pasarlo a mensual no crea deudas de meses anteriores', async () => {
    const { app, id, dues, payment, draft } = await setup();
    await app.fixedPayments.saveFixedPayment(id, null, { ...draft, name: 'Seguro', frequency: 'ANUAL', anchorDate: '2027-01-10' });
    expect((await dues('Seguro')).map((o) => o.dueDate)).toEqual(['2027-01-10']);
    const seguro = await payment('Seguro');
    expect(nextDueDate(seguro, '2027-01-11')).toBe('2028-01-10');
    app.setDay('2027-03-05');
    await app.fixedPayments.saveFixedPayment(id, seguro.id, { ...draft, name: 'Seguro', dueDay: 20 });
    expect((await dues('Seguro')).map((o) => o.dueDate)).not.toContain('2027-02-20');
    expect((await dues('Seguro')).map((o) => o.dueDate)).toContain('2027-03-20');
  });

  it('29 de febrero: en años normales vence el 28', () => {
    const leap = { ...base, id: 1, name: 'x', categoryId: 1, active: true, startMonth: '2028-02', frequency: 'ANUAL' as const, dueDay: 29, anchorDate: '2028-02-29', endDate: null };
    expect(nextDueDate(leap, '2028-03-01')).toBe('2029-02-28');
  });

  it('rechaza fechas que no tienen sentido', async () => {
    const { app, id, draft } = await setup();
    const save = (extra: object) => app.fixedPayments.saveFixedPayment(id, null, { ...draft, name: 'X', ...extra });
    await expect(save({ frequency: 'SEMANAL', anchorDate: null })).rejects.toMatchObject({ code: 'FECHA_INVALIDA' });
    await expect(save({ frequency: 'ANUAL', anchorDate: '2028-01-01' })).rejects.toMatchObject({ code: 'FECHA_LEJANA' });
    await expect(save({ frequency: 'SEMANAL', anchorDate: '2026-12-20', endDate: '2026-12-19' })).rejects.toMatchObject({ code: 'FECHA_FIN' });
    await expect(save({ endDate: '2026-12-16' })).rejects.toMatchObject({ code: 'FECHA_PASADA' });
  });

  it('el respaldo lleva los campos nuevos y acepta uno que no los tiene', async () => {
    const { app, id, payment, draft } = await setup();
    const clase = { name: 'Clase', frequency: 'SEMANAL' as const, anchorDate: '2026-12-18', endDate: '2027-01-05' };
    await app.fixedPayments.saveFixedPayment(id, null, { ...draft, ...clase });
    await app.goals.save(id, null, { name: 'Laptop', targetCents: 100_000, deadline: '2027-01-13' });
    const backup = await app.backup.build(id);
    await app.backup.restore(id, JSON.stringify(backup));
    expect(await payment('Clase')).toMatchObject(clase);
    expect((await app.goals.list(id))[0].deadline).toBe('2027-01-13');

    const old = {
      ...backup,
      schemaVersion: 6,
      fixedPayments: backup.fixedPayments.map(({ frequency: _f, anchorDate: _a, endDate: _e, ...p }) => p),
      goals: backup.goals.map(({ deadline: _d, ...g }) => g),
    };
    await app.backup.restore(id, JSON.stringify(old));
    expect(await payment('Clase')).toMatchObject({ frequency: 'MENSUAL', anchorDate: null, endDate: null });
    expect((await app.goals.list(id))[0].deadline).toBeNull();
  });
});
