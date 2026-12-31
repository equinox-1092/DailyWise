/** No se puede asignar algo que no existe, saltarse un paso ni dejar datos que se contradigan, aunque falle la pantalla. */
import { validateStep } from '@/app/features/onboarding/domain/setup-draft';
import type { MovementDraft } from '@/app/features/movements/domain/movement';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const GHOST = 9_999;
const start = async () => {
  const app = setupApp();
  const ana = (await app.auth.register('ana', 'clave1234')).id;
  const beto = (await app.auth.register('beto', 'clave1234')).id;
  const profile = await app.onboarding.completeSetup(ana, draftA);
  await app.onboarding.completeSetup(beto, draftA);
  await app.budget.home(ana, profile);
  const [food, transport] = await app.categoryCatalog.listCategories(ana);
  const [foreign] = await app.categoryCatalog.listCategories(beto);
  const light = (await app.fixedPayments.listFixedPayments(ana)).find((p) => p.name === 'Luz')!;
  const occurrence = async () => (await app.fixedPayments.upcomingOccurrences(ana)).find((o) => o.fixedPaymentId === light.id)!;
  const items = async () => (await app.movements.page(ana, { month: '2026-12', limit: 50 })).items;
  return { app, ana, beto, profile, food, transport, foreign, light, occurrence, items };
};
const income = (categoryId: number | null): MovementDraft => ({ ...expense(100, 0), type: 'INGRESO', necessity: null, categoryId });

describe('categorías', () => {
  it('un movimiento o pago fijo no usa una inexistente, de otro usuario o archivada', async () => {
    const { app, ana, food, foreign, items } = await start();
    await app.categoryCatalog.setCategoryArchived(ana, food.id, true);
    const before = (await app.fixedPayments.listFixedPayments(ana)).length;
    for (const id of [GHOST, foreign.id, food.id]) {
      const code = { code: 'CATEGORIA_NO_DISPONIBLE' };
      await expect(app.movements.add(ana, expense(100, id))).rejects.toMatchObject(code);
      await expect(app.movements.add(ana, income(id))).rejects.toMatchObject(code);
      await expect(
        app.fixedPayments.saveFixedPayment(ana, null, { name: 'Gas', amountCents: 100, categoryId: id, dueDay: 5, remindDaysBefore: 1 }),
      ).rejects.toMatchObject(code);
    }
    expect(await items()).toEqual([]);
    expect(await app.fixedPayments.listFixedPayments(ana)).toHaveLength(before);
  });

  it('lo que ya usaba una categoría archivada se puede seguir editando, y no pasar a otra archivada', async () => {
    const { app, ana, food, transport, light } = await start();
    const m = await app.movements.add(ana, expense(100, food.id));
    for (const id of [food.id, transport.id, light.categoryId]) await app.categoryCatalog.setCategoryArchived(ana, id, true);
    await app.movements.update(ana, m.id, expense(200, food.id));
    await app.fixedPayments.saveFixedPayment(ana, light.id, { ...light, amountCents: 13_000 });
    await expect(app.movements.update(ana, m.id, expense(200, transport.id))).rejects.toMatchObject({ code: 'CATEGORIA_NO_DISPONIBLE' });
  });

  it('siempre queda una activa', async () => {
    const { app, ana } = await start();
    const all = await app.categoryCatalog.listCategories(ana);
    for (const c of all.slice(1)) await app.categoryCatalog.setCategoryArchived(ana, c.id, true);
    await expect(app.categoryCatalog.setCategoryArchived(ana, all[0].id, true)).rejects.toMatchObject({ code: 'ULTIMA_CATEGORIA' });
    expect(await app.categoryCatalog.listCategories(ana)).toHaveLength(1);
    await expect(app.categoryCatalog.removeCategory(ana, all[0].id, null)).rejects.toMatchObject({ code: 'ULTIMA_CATEGORIA' });
  });

  it('eliminar una con gastos y pagos fijos los pasa a la elegida, también lo borrado que se puede deshacer', async () => {
    const { app, ana, beto, food, foreign, light, items } = await start();
    const id = light.categoryId;
    const kept = await app.movements.add(ana, expense(100, id));
    const undone = await app.movements.add(ana, expense(200, id));
    const removal = await app.movements.remove(ana, undone.id);
    for (const to of [null, id]) await expect(app.categoryCatalog.removeCategory(ana, id, to)).rejects.toMatchObject({ code: 'CATEGORIA_REQUERIDA' });
    for (const to of [GHOST, foreign.id]) await expect(app.categoryCatalog.removeCategory(ana, id, to)).rejects.toMatchObject({ code: 'CATEGORIA_NO_DISPONIBLE' });
    await expect(app.categoryCatalog.removeCategory(beto, id, foreign.id)).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });

    await app.categoryCatalog.removeCategory(ana, id, food.id);
    await app.movements.undoRemove(ana, removal);
    expect((await app.categoryCatalog.listCategories(ana, true)).some((c) => c.id === id)).toBe(false);
    expect((await items()).map((m) => [m.id, m.categoryId]).sort()).toEqual([[kept.id, food.id], [undone.id, food.id]]);
    expect((await app.fixedPayments.listFixedPayments(ana)).find((p) => p.id === light.id)!.categoryId).toBe(food.id);
  });

  it('una sin usar se elimina sin elegir otra', async () => {
    const { app, ana } = await start();
    await app.categoryCatalog.saveCategory(ana, null, { name: 'Mascota', icon: 'paw', monthlyBudgetCents: 0 });
    const pet = (await app.categoryCatalog.listCategories(ana)).find((c) => c.name === 'Mascota')!;
    expect(await app.categoryCatalog.categoryInUse(ana, pet.id)).toBe(false);
    await app.categoryCatalog.removeCategory(ana, pet.id, null);
    expect((await app.categoryCatalog.listCategories(ana, true)).some((c) => c.id === pet.id)).toBe(false);
  });
});

it('editar algo que no existe, es de otro o se eliminó avisa en vez de decir "Guardado"', async () => {
  const { app, ana, beto, food, foreign, light } = await start();
  const other = await app.movements.add(beto, expense(100, foreign.id));
  const missing = { code: 'NO_ENCONTRADO' };
  await app.fixedPayments.deactivateFixedPayment(ana, light.id);
  await expect(app.movements.update(ana, other.id, expense(1, food.id))).rejects.toMatchObject(missing);
  await expect(app.movements.remove(ana, other.id)).rejects.toMatchObject(missing);
  await expect(app.fixedPayments.saveFixedPayment(ana, GHOST, light)).rejects.toMatchObject(missing);
  await expect(app.fixedPayments.saveFixedPayment(ana, light.id, light)).rejects.toMatchObject(missing);
  await expect(app.categoryCatalog.saveCategory(ana, foreign.id, { ...foreign, name: 'Nueva' })).rejects.toMatchObject(missing);
  await expect(app.goals.save(ana, GHOST, { name: 'Nueva', targetCents: 100 })).rejects.toMatchObject(missing);
});

it('opciones inventadas', async () => {
  const { app, ana, food } = await start();
  for (const bad of [{ type: 'REGALO' }, { paymentMethod: 'BITCOIN' }, { necessity: 'QUIZAS' }]) {
    await expect(app.movements.add(ana, { ...expense(100, food.id), ...bad } as MovementDraft)).rejects.toMatchObject({ code: 'OPCION_INVALIDA' });
  }
});

describe('pagos fijos', () => {
  it('un gasto no se enlaza a un vencimiento que no existe o ya se pagó', async () => {
    const { app, ana, food, light, occurrence, items } = await start();
    const occ = await occurrence();
    await app.movements.payOccurrence(ana, occ, light, 12_000, 'DEBITO');
    for (const id of [GHOST, occ.id]) {
      await expect(app.movements.add(ana, { ...expense(100, food.id), fixedOccurrenceId: id })).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });
    }
    expect(await items()).toHaveLength(1);
  });

  it('un pago fijo no se convierte en ingreso', async () => {
    const { app, ana, light, occurrence, items } = await start();
    const paid = await app.movements.payOccurrence(ana, await occurrence(), light, 12_000, 'DEBITO');
    await expect(app.movements.update(ana, paid.id, income(null))).rejects.toMatchObject({ code: 'PAGO_FIJO_ES_GASTO' });
    expect((await items())[0].type).toBe('GASTO');
  });

  it('eliminar, pagar otra vez y deshacer no lo deja pagado dos veces', async () => {
    const { app, ana, light, occurrence, items } = await start();
    const occ = await occurrence();
    const first = await app.movements.payOccurrence(ana, occ, light, 12_000, 'DEBITO');
    const gone = await app.movements.remove(ana, first.id);
    const second = await app.movements.payOccurrence(ana, occ, light, 12_000, 'DEBITO');
    await expect(app.movements.undoRemove(ana, gone)).rejects.toMatchObject({ code: 'PAGO_FIJO_CAMBIO' });
    expect((await items()).map((m) => m.id)).toEqual([second.id]);
    expect((await occurrence()).paidMovementId).toBe(second.id);
  });
});

describe('metas y ahorro', () => {
  it('dos operaciones a la vez no usan el mismo dinero', async () => {
    const { app, ana, profile } = await start();
    await app.goals.save(ana, null, { name: 'Laptop', targetCents: 900_000 });
    const [goal] = await app.goals.list(ana);
    const all = await app.savings.spendable(ana, profile);
    const twice = async (f: () => Promise<unknown>) => (await Promise.allSettled([f(), f()])).map((r) => r.status);
    const once = ['fulfilled', 'rejected'];
    expect(await twice(() => app.goals.contribute(ana, profile, goal.id, all))).toEqual(once);
    expect(await app.savings.spendable(ana, profile)).toBe(0);
    expect(await twice(() => app.goals.withdraw(ana, goal.id, all))).toEqual(once);
    expect(await twice(() => app.savings.setAside(ana, profile, all))).toEqual(once);
    expect(await twice(() => app.savings.withdraw(ana, all))).toEqual(once);
    expect(await app.savings.spendable(ana, profile)).toBe(all);
  });

  it('deshacer dos veces no duplica lo ahorrado', async () => {
    const { app, ana, profile } = await start();
    await app.goals.save(ana, null, { name: 'Laptop', targetCents: 9_000 });
    const [goal] = await app.goals.list(ana);
    await app.goals.contribute(ana, profile, goal.id, 1_000);
    const removed = await app.goals.remove(ana, goal.id);
    await expect(app.goals.contribute(ana, profile, goal.id, 100)).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });
    await Promise.all([app.goals.undoRemove(ana, removed), app.goals.undoRemove(ana, removed)]);
    expect((await app.goals.list(ana))[0].savedCents).toBe(1_000);
  });
});

describe('configuración inicial', () => {
  it.each(['incomeType', 'expenseStyle', 'fixedIncome', 'cushionCents', 'openingBalanceCents', 'savings'])('no termina sin %s', async (field) => {
    const app = setupApp();
    const { id } = await app.auth.register('rita', 'clave1234');
    await expect(app.onboarding.completeSetup(id, { ...draftA, [field]: undefined })).rejects.toHaveProperty('code');
    expect((await app.onboarding.state(id)).profile).toBeNull();
    expect(await app.categoryCatalog.listCategories(id)).toEqual([]);
  });

  it('terminarla dos veces no duplica los pagos fijos', async () => {
    const app = setupApp();
    const { id } = await app.auth.register('rita', 'clave1234');
    await Promise.all([app.onboarding.completeSetup(id, draftA), app.onboarding.completeSetup(id, draftA)]);
    expect(await app.fixedPayments.listFixedPayments(id)).toHaveLength(3);
  });

  it('días de cobro repetidos y opciones inventadas no pasan', () => {
    const pay = (patch: object) => validateStep('INGRESO_FIJO', { ...draftA, fixedIncome: { ...draftA.fixedIncome, ...patch } }, '2026-12-16');
    expect(pay({ frequency: 'QUINCENAL', payDays: [15, 15] })).toEqual({ diasCobro: 'DIA_INVALIDO' });
    expect(pay({ frequency: 'QUINCENAL', payDays: [15, 31] })).toEqual({});
    expect(pay({ frequency: 'DIARIO', payDays: [] })).toEqual({ frecuencia: 'DIA_INVALIDO' });
    expect(validateStep('TIPO_INGRESO', { incomeType: 'X' as never }, '2026-12-16')).toHaveProperty('tipoIngreso');
    expect(validateStep('TIPO_GASTO', { expenseStyle: 'X' as never }, '2026-12-16')).toHaveProperty('tipoGasto');
  });
});
