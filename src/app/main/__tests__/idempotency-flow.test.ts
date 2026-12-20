/** Tocar "Guardar" varias veces no debe duplicar dinero. */
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const start = async () => {
  const app = setupApp();
  const user = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(user.id, draftA);
  const [food] = await app.categoryCatalog.listCategories(user.id);
  const count = async () => (await app.movements.page(user.id, { month: '2026-12', limit: 50 })).items.length;
  return { app, user, profile, food, count };
};

describe('idempotencia', () => {
  it('la misma clave guarda un solo movimiento, aunque los toques coincidan', async () => {
    const { app, user, food, count } = await start();
    const add = () => app.movements.add(user.id, expense(3_000, food.id), 'clave-1');
    const saved = await Promise.all([add(), add(), add()]);
    // Otra inserción en medio: el reintento debe devolver el original, no el último id.
    const other = await app.movements.add(user.id, expense(500, food.id), 'clave-2');
    saved.push(await add());
    expect(new Set(saved.map((m) => m.id)).size).toBe(1);
    expect(other.id).not.toBe(saved[0].id);
    expect(await count()).toBe(2);
  });

  it('dos gastos iguales con claves distintas, o sin clave, sí se guardan', async () => {
    const { app, user, food, count } = await start();
    for (const key of ['a', 'b', undefined, undefined]) await app.movements.add(user.id, expense(3_000, food.id), key);
    expect(await count()).toBe(4);
  });

  it('la clave es por usuario', async () => {
    const { app, user, food, count } = await start();
    const beto = await app.auth.register('beto', 'clave1234');
    await app.onboarding.completeSetup(beto.id, draftA);
    const [other] = await app.categoryCatalog.listCategories(beto.id);
    await app.movements.add(user.id, expense(3_000, food.id), 'igual');
    await app.movements.add(beto.id, expense(3_000, other.id), 'igual');
    expect(await count()).toBe(1);
    expect((await app.movements.page(beto.id, { month: '2026-12', limit: 50 })).items).toHaveLength(1);
  });

  it('un vencimiento se paga una sola vez', async () => {
    const { app, user, profile, count } = await start();
    await app.budget.home(user.id, profile);
    const light = (await app.fixedPayments.listFixedPayments(user.id)).find((p) => p.name === 'Luz')!;
    const occ = (await app.fixedPayments.upcomingOccurrences(user.id)).find((o) => o.fixedPaymentId === light.id)!;
    const pay = () => app.movements.payOccurrence(user.id, occ, light, 12_000, 'DEBITO');
    const results = await Promise.allSettled([pay(), pay()]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    // "Ya lo pagué" tarde no borra el enlace con el gasto.
    await app.fixedPayments.markOccurrenceSettled(user.id, occ.id);
    expect((await app.fixedPayments.upcomingOccurrences(user.id)).find((o) => o.id === occ.id)!.paidMovementId).not.toBeNull();
    expect(await count()).toBe(1);
  });

  it('apartar y eliminar una meta tampoco se repiten', async () => {
    const { app, user, profile } = await start();
    const aside = () => app.savings.setAside(user.id, profile, 1_000, 'ahorro-1');
    await Promise.all([aside(), aside()]);
    expect((await app.budget.home(user.id, profile)).savings.totalSavedCents).toBe(1_000);

    await app.goals.save(user.id, null, { name: 'Laptop', targetCents: 50_000 });
    const [goal] = await app.goals.list(user.id);
    await app.goals.contribute(user.id, profile, goal.id, 2_000);
    const removed = await Promise.allSettled([app.goals.remove(user.id, goal.id), app.goals.remove(user.id, goal.id)]);
    expect(removed.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect((await app.budget.home(user.id, profile)).savings.totalSavedCents).toBe(1_000);
  });
});
