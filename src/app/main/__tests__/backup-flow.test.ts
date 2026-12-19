/** Integración de la Fase 3: respaldo JSON (ida y vuelta, validación y atomicidad) contra SQLite real. */
import type { Backup } from '@/app/features/backup/domain/backup-format';
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

/** Cambia cada id por su posición: dos respaldos iguales salvo ids quedan idénticos. */
const normalize = (b: Backup) => {
  const rank = (ids: number[]) => new Map([...ids].sort((x, y) => x - y).map((id, i) => [id, i + 1]));
  const cat = rank(b.categories.map((c) => c.id));
  const pay = rank(b.fixedPayments.map((p) => p.id));
  const occ = rank(b.fixedOccurrences.map((o) => o.id));
  const mov = rank(b.movements.map((m) => m.id));
  const goal = rank(b.goals.map((g) => g.id));
  const ref = (map: Map<number, number>, id: number | null) => (id === null ? null : map.get(id));
  return {
    ...b,
    exportedAt: 0,
    categories: b.categories.map((c) => ({ ...c, id: cat.get(c.id) })),
    fixedPayments: b.fixedPayments.map((p) => ({ ...p, id: pay.get(p.id), categoryId: cat.get(p.categoryId) })),
    fixedOccurrences: b.fixedOccurrences.map((o) => ({ ...o, id: occ.get(o.id), fixedPaymentId: pay.get(o.fixedPaymentId), paidMovementId: ref(mov, o.paidMovementId) })),
    movements: b.movements.map((m) => ({ ...m, id: mov.get(m.id), categoryId: ref(cat, m.categoryId), fixedOccurrenceId: ref(occ, m.fixedOccurrenceId) })),
    goals: b.goals.map((g) => ({ ...g, id: goal.get(g.id) })),
    savingsEntries: b.savingsEntries.map((s) => ({ ...s, goalId: ref(goal, s.goalId) })),
  };
};

/** Un usuario con un poco de todo: pagos fijos pagados, metas (una eliminada), categoría archivada, racha y un mes cerrado. */
const richUser = async () => {
  const app = setupApp();
  const ana = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(ana.id, draftA);
  const [food, transport] = await app.categoryCatalog.listCategories(ana.id);
  await app.budget.home(ana.id, profile);
  await app.movements.add(ana.id, { ...expense(3_000, transport.id), necessity: 'INNECESARIO', description: 'Taxi "rápido", noche' });
  const light = (await app.fixedPayments.listFixedPayments(ana.id)).find((p) => p.name === 'Luz')!;
  const occ = (await app.fixedPayments.upcomingOccurrences(ana.id)).find((o) => o.fixedPaymentId === light.id && !o.paidDate)!;
  await app.movements.payOccurrence(ana.id, occ, light, 13_500, 'YAPE_PLIN');
  await app.categoryCatalog.setCategoryArchived(ana.id, transport.id, true);

  await app.goals.save(ana.id, null, { name: 'Laptop', targetCents: 250_000 });
  await app.goals.save(ana.id, null, { name: 'Viaje', targetCents: 100_000 });
  const [laptop, trip] = await app.goals.list(ana.id);
  await app.goals.contribute(ana.id, profile, laptop.id, 20_000);
  await app.goals.contribute(ana.id, profile, trip.id, 5_000);
  await app.goals.remove(ana.id, trip.id);
  await app.savings.setAside(ana.id, profile, 10_000);

  app.setDay('2026-12-17');
  await app.streaks.confirmNoSpendToday(ana.id);
  // Un gasto eliminado (pendiente de deshacer) no viaja en el respaldo.
  const gone = await app.movements.add(ana.id, expense(1_000, food.id, '2026-12-17'));
  await app.movements.remove(ana.id, gone.id);

  app.setDay('2027-01-03');
  await app.movements.add(ana.id, { ...expense(300_000, food.id, '2027-01-02'), type: 'INGRESO', categoryId: null, necessity: null });
  await app.streaks.summary(ana.id, profile); // cierra diciembre
  return { app, ana, profile };
};

describe('respaldo JSON', () => {
  it('ida y vuelta: otro usuario queda con los mismos datos, presupuesto, rachas y metas', async () => {
    const { app, ana, profile } = await richUser();
    const original = await app.backup.build(ana.id);
    expect(original.monthClosures).toHaveLength(1);
    expect(original.goals.some((g) => g.archivedAt !== null)).toBe(true);
    expect(original.categories.some((c) => c.archived)).toBe(true);
    expect(JSON.stringify(original)).not.toMatch(/clave1234|password|salt/);

    const beto = await app.auth.register('beto', 'clave1234');
    const restored = await app.backup.restore(beto.id, JSON.stringify(original));
    expect(restored).toEqual(profile);
    expect(normalize(await app.backup.build(beto.id))).toEqual(normalize(original));

    const strip = <T extends object>(x: T) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'id' || k === 'computedAt' ? undefined : v)));
    expect(strip(await app.budget.home(beto.id, restored))).toEqual(strip(await app.budget.home(ana.id, profile)));
    expect(await app.streaks.summary(beto.id, restored)).toEqual(await app.streaks.summary(ana.id, profile));
    expect(strip(await app.goals.list(beto.id))).toEqual(strip(await app.goals.list(ana.id)));
    // Los datos de ana no se tocaron (home() solo agregó el presupuesto de hoy).
    const after = normalize(await app.backup.build(ana.id));
    expect({ ...after, budgetSnapshots: after.budgetSnapshots.slice(0, original.budgetSnapshots.length) }).toEqual(normalize(original));
  });

  it('importar reemplaza los datos del usuario, no los suma', async () => {
    const { app, ana } = await richUser();
    const backup = JSON.stringify(await app.backup.build(ana.id));
    await app.backup.restore(ana.id, backup);
    await app.backup.restore(ana.id, backup);
    expect(normalize(await app.backup.build(ana.id))).toEqual(normalize(JSON.parse(backup)));
  });

  it('el pago fijo hecho con un gasto eliminado se respalda como pendiente', async () => {
    const app = setupApp();
    const u = await app.auth.register('rita', 'clave1234');
    const profile = await app.onboarding.completeSetup(u.id, draftA);
    await app.budget.home(u.id, profile);
    const internet = (await app.fixedPayments.listFixedPayments(u.id)).find((p) => p.name === 'Internet')!;
    const occ = (await app.fixedPayments.upcomingOccurrences(u.id)).find((o) => o.fixedPaymentId === internet.id)!;
    const paid = await app.movements.payOccurrence(u.id, occ, internet, 9_000, 'DEBITO');
    await app.movements.remove(u.id, paid.id);
    const b = await app.backup.build(u.id);
    expect(b.fixedOccurrences.find((o) => o.dueDate === occ.dueDate && o.paidMovementId === null)?.paidDate).toBeNull();
    const other = await app.auth.register('otro', 'clave1234');
    await expect(app.backup.restore(other.id, JSON.stringify(b))).resolves.toEqual(profile);
  });

  describe('todo perfil que la app puede crear se respalda y se restaura', () => {
    const shapes: [string, SetupDraft, Parameters<ReturnType<typeof setupApp>['onboarding']['changeProfile']>[2] | null][] = [
      ['fijo quincenal', { ...draftA, fixedIncome: { amountCents: 150_000, frequency: 'QUINCENAL', payDays: [15, 31], nextPayDate: '2026-12-31' } }, null],
      // Al pasar de quincenal a semanal quedan los días anteriores: no se usan, pero se guardan.
      ['fijo semanal', { ...draftA, fixedIncome: { amountCents: 70_000, frequency: 'SEMANAL', payDays: [15, 31], nextPayDate: '2026-12-18' } }, null],
      [
        'cambiado a variable',
        draftA,
        { incomeType: 'VARIABLE', expenseStyle: 'FLUCTUANTES', variableIncome: { availableCents: 0, nextEstimatedDate: null, referenceMonthlyCents: null, savingsPercent: 1_500 }, cushionCents: 0 },
      ],
      [
        'variable con promedio y fecha estimada',
        { incomeType: 'VARIABLE', expenseStyle: 'FLUCTUANTES', variableIncome: { availableCents: 50_000, nextEstimatedDate: '2026-12-28', referenceMonthlyCents: 200_000, savingsPercent: 0 }, cushionCents: 0, fixedPayments: [] },
        null,
      ],
    ];

    it.each(shapes)('%s', async (_name, draft, change) => {
      const app = setupApp();
      const u = await app.auth.register('uno', 'clave1234');
      let profile = await app.onboarding.completeSetup(u.id, draft);
      if (change) profile = await app.onboarding.changeProfile(u.id, profile, change);
      await app.goals.save(u.id, null, { name: 'Sin aportes', targetCents: 10_000 });
      const [goal] = await app.goals.list(u.id);
      await app.goals.remove(u.id, goal.id);
      await app.budget.home(u.id, profile);

      await app.backup.shareBackup(u.id); // valida antes de compartir
      const other = await app.auth.register('dos', 'clave1234');
      await expect(app.backup.restore(other.id, app.shared.at(-1)!.content)).resolves.toEqual(profile);
      expect(normalize(await app.backup.build(other.id))).toEqual(normalize(await app.backup.build(u.id)));
    });
  });

  describe('archivos inválidos: se rechazan sin cambiar nada', () => {
    const broken: [string, (b: Backup) => unknown][] = [
      ['no es JSON', () => '{ esto no'],
      ['otro formato', (b) => ({ ...b, format: 'otra-app' })],
      ['versión desconocida', (b) => ({ ...b, version: 2 })],
      ['base más nueva que la app', (b) => ({ ...b, schemaVersion: 99 })],
      ['monto negativo', (b) => ({ ...b, movements: b.movements.map((m, i) => (i === 0 ? { ...m, amountCents: -100 } : m)) })],
      ['monto con decimales', (b) => ({ ...b, movements: b.movements.map((m, i) => (i === 0 ? { ...m, amountCents: 10.5 } : m)) })],
      ['fecha imposible', (b) => ({ ...b, movements: b.movements.map((m, i) => (i === 0 ? { ...m, date: '2026-02-30' } : m)) })],
      ['categoría que no existe', (b) => ({ ...b, movements: b.movements.map((m, i) => (i === 0 ? { ...m, categoryId: 999_999 } : m)) })],
      ['pago con un gasto que no existe', (b) => ({ ...b, fixedOccurrences: b.fixedOccurrences.map((o) => (o.paidMovementId ? { ...o, paidMovementId: 999_999 } : o)) })],
      ['aporte a una meta que no existe', (b) => ({ ...b, goals: [] })],
      ['perfil sin ingreso fijo', (b) => ({ ...b, profile: { ...b.profile, fixedIncome: null } })],
      ['perfil con ahorro de 150 %', (b) => ({ ...b, profile: { ...b.profile, savings: { mode: 'PORCENTAJE', value: 15_000 } } })],
      ['campo desconocido', (b) => ({ ...b, password_hash: 'x' })],
      ['ids repetidos', (b) => ({ ...b, categories: [...b.categories, b.categories[0]] })],
    ];

    it.each(broken)('%s', async (_name, corrupt) => {
      const { app, ana } = await richUser();
      const before = await app.backup.build(ana.id);
      const bad = corrupt(structuredClone(before));
      await expect(app.backup.restore(ana.id, typeof bad === 'string' ? bad : JSON.stringify(bad))).rejects.toMatchObject({ code: 'RESPALDO_INVALIDO' });
      expect(await app.backup.build(ana.id)).toEqual({ ...before, exportedAt: expect.any(Number) });
    });
  });

  it('importar desde un archivo: cancelar no hace nada; compartir usa un nombre con la fecha', async () => {
    const { app, ana } = await richUser();
    app.pick(null);
    await expect(app.backup.pickBackup()).resolves.toBeNull();
    await app.backup.shareBackup(ana.id);
    expect(app.shared.at(-1)?.name).toBe('dailywise-respaldo-2027-01-03.json');
    app.pick(app.shared.at(-1)!.content);
    const picked = await app.backup.pickBackup();
    expect(picked).toMatchObject({ encrypted: false });
    await expect(app.backup.restore(ana.id, picked!.text)).resolves.toMatchObject({ incomeType: 'FIJO' });
  });
});
