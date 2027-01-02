/** Presupuesto mensual y dinero disponible: dos cuentas distintas que tienen que cuadrar entre sí. */
import { budgetSummary, limitRows } from '@/app/features/categories/domain/limits';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

/** S/ 1,555.98 con el sueldo ya dentro y S/ 850.00 reservados para ahorrar. */
const draft: SetupDraft = {
  ...draftA,
  fixedIncome: { amountCents: 123_000, frequency: 'MENSUAL', payDays: [30], nextPayDate: '2026-12-30' },
  savings: { mode: 'MONTO', value: 85_000 },
  fixedPayments: [],
  cushionCents: 0,
  openingBalanceCents: 155_598,
  hasLastSalary: true,
};
const LIMITS: Record<string, number> = { Comida: 2_000, Servicios: 10_000, Transporte: 10_000, Juegos: 45_608, Salud: 1_500, Educación: 0, Ropa: 0, Otros: 1_490 };
const EXCEEDED = { code: 'PRESUPUESTO_EXCEDIDO', field: 'presupuesto' };

const start = async (over: Partial<SetupDraft> = {}) => {
  const app = setupApp();
  const { id } = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(id, { ...draft, ...over });
  const named = async (name: string) => (await app.categoryCatalog.listCategories(id, true)).find((c) => c.name === name)!;
  return {
    app,
    id,
    profile,
    named,
    setAll: async (limits: Record<string, number>) => app.categoryCatalog.setLimits(id, await Promise.all(Object.entries(limits).map(async ([name, monthlyBudgetCents]) => ({ id: (await named(name)).id, monthlyBudgetCents })))),
    spend: async (name: string, cents: number) => app.movements.add(id, expense(cents, (await named(name)).id)),
    /** Lo que muestra Categorías. */
    shown: async (p = profile) => {
      const [categories, totals, money] = await Promise.all([app.categoryCatalog.listCategories(id, true), app.movements.monthTotals(id, '2026-12'), app.budget.assignable(id, p)]);
      const summary = budgetSummary(limitRows(categories, totals.byCategory), totals.expenseCents - totals.fixedCents, money.availableCents);
      // Las dos restas de la pantalla siempre cuadran.
      expect(summary.assignedCents - summary.spentCents + summary.outsideCents).toBe(summary.remainingCents);
      expect(money.availableCents - summary.remainingCents).toBe(summary.unassignedCents);
      return { ...summary, balanceCents: money.parts.balanceCents, savingsCents: money.parts.savedCents + money.parts.pendingSavingsCents, paymentsCents: money.parts.pendingPaymentsCents, availableCents: money.availableCents };
    },
  };
};

describe('caso obligatorio', () => {
  const EXPECTED = { balanceCents: 109_790, savingsCents: 85_000, paymentsCents: 0, availableCents: 24_790, assignedCents: 70_598, spentCents: 45_808, outsideCents: 0, remainingCents: 24_790, unassignedCents: 0 };

  it('S/ 1,555.98, S/ 850.00 de ahorro y S/ 458.08 gastados', async () => {
    const c = await start();
    await c.setAll(LIMITS);
    expect(await c.shown()).toMatchObject({ availableCents: 70_598, assignedCents: 70_598, remainingCents: 70_598, unassignedCents: 0 });
    await c.spend('Comida', 989);
    await c.spend('Juegos', 44_819);
    expect(await c.shown()).toEqual(EXPECTED);
  });

  it('da lo mismo poner los límites después de gastar, y apartar el ahorro no lo cambia', async () => {
    const c = await start();
    await c.setAll(Object.fromEntries(Object.keys(LIMITS).map((name) => [name, 0])));
    await c.spend('Comida', 989);
    await c.spend('Juegos', 44_819);
    await c.setAll(LIMITS);
    expect(await c.shown()).toEqual(EXPECTED);
    await c.app.savings.setAside(c.id, c.profile, 85_000);
    expect(await c.shown()).toEqual(EXPECTED);
  });

  it('Ahorro del mes, Categorías e Inicio parten del mismo dinero', async () => {
    const c = await start();
    await c.spend('Juegos', 45_808);
    const { availableCents, balanceCents } = await c.shown();
    expect((await c.app.budget.home(c.id, c.profile)).balanceCents).toBe(balanceCents);
    // Mañana el monto del día reparte justo ese dinero.
    c.app.setDay('2026-12-17');
    expect((await c.app.budget.home(c.id, c.profile)).budget.freeCents).toBe(availableCents);
  });
});

describe('no se reparte dinero que no existe', () => {
  it('bloquea un céntimo de más, al editar, al crear y de varios a la vez, y no guarda nada', async () => {
    const c = await start();
    await c.setAll(LIMITS);
    const food = await c.named('Comida');
    const before = await c.app.categoryCatalog.listCategories(c.id, true);
    await expect(c.app.categoryCatalog.saveCategory(c.id, food.id, { ...food, monthlyBudgetCents: 2_001 })).rejects.toMatchObject(EXCEEDED);
    await expect(c.app.categoryCatalog.saveCategory(c.id, null, { name: 'Mascota', icon: 'paw', monthlyBudgetCents: 1 })).rejects.toMatchObject(EXCEEDED);
    await expect(c.setAll({ Comida: 3_000, Salud: 501 })).rejects.toMatchObject(EXCEEDED);
    expect(await c.app.categoryCatalog.listCategories(c.id, true)).toEqual(before);
    // Pasar dinero de una a otra sí se puede.
    await c.setAll({ Comida: 3_000, Salud: 500 });
    expect(await c.shown()).toMatchObject({ assignedCents: 70_598, unassignedCents: 0 });
  });

  it('el ahorro, los pagos y el próximo sueldo no se pueden asignar', async () => {
    const c = await start({ cushionCents: 4_000, fixedPayments: draftA.fixedPayments });
    const { availableCents, balanceCents, savingsCents, paymentsCents } = await c.shown();
    expect(paymentsCents).toBeGreaterThan(0);
    expect(balanceCents - savingsCents - paymentsCents - 4_000).toBe(Math.min(availableCents, 155_598));
  });

  it('al subir el ahorro, lo asignado de más se dice y se puede bajar, pero no subir', async () => {
    const c = await start();
    await c.setAll(LIMITS);
    const profile = await c.app.onboarding.changeProfile(c.id, c.profile, { ...profileToDraft(c.profile, c.app.budget.today()), savings: { mode: 'MONTO', value: 90_000 } });
    expect(await c.shown(profile)).toMatchObject({ availableCents: 65_598, assignedCents: 70_598, unassignedCents: -5_000 });
    await expect(c.setAll({ Comida: 2_001 })).rejects.toMatchObject(EXCEEDED);
    await c.setAll({ Juegos: 41_608 });
    expect(await c.shown(profile)).toMatchObject({ unassignedCents: -1_000 });
    // Guardar otra cosa de la categoría sigue funcionando.
    const food = await c.named('Comida');
    await c.app.categoryCatalog.saveCategory(c.id, food.id, { ...food, name: 'Comidas' });
  });

  it('deshacer un ajuste vuelve a como estaba aunque ya no quepa', async () => {
    const c = await start();
    await c.setAll(LIMITS);
    await c.spend('Ropa', 10_000);
    const { maxCents } = await c.app.budget.assignable(c.id, c.profile);
    const rows = limitRows(await c.app.categoryCatalog.listCategories(c.id), (await c.app.movements.monthTotals(c.id, '2026-12')).byCategory);
    const { undo } = await c.app.categoryCatalog.fitLimits(c.id, rows, maxCents);
    expect(await c.shown()).toMatchObject({ unassignedCents: 0 });
    await undo();
    expect(await c.shown()).toMatchObject({ assignedCents: 70_598, unassignedCents: -10_000 });
  });

  it('al configurar tampoco', async () => {
    const app = setupApp();
    const { id } = await app.auth.register('ana', 'clave1234');
    await expect(app.onboarding.completeSetup(id, { ...draft, categoryEstimates: { ...LIMITS, Otros: 1_491 } })).rejects.toMatchObject({ code: 'PRESUPUESTO_EXCEDIDO' });
    expect((await app.onboarding.state(id)).profile).toBeNull();
    await app.onboarding.completeSetup(id, { ...draft, categoryEstimates: LIMITS });
  });
});

describe('lo gastado baja una sola vez', () => {
  it('pasarse de un límite baja el saldo, no lo que queda en los demás', async () => {
    const c = await start();
    await c.setAll({ ...LIMITS, Juegos: 35_608 }); // S/ 100 sin asignar
    await c.spend('Comida', 3_000); // S/ 10 más que su límite
    expect(await c.shown()).toMatchObject({ balanceCents: 152_598, availableCents: 67_598, spentCents: 3_000, outsideCents: 1_000, remainingCents: 58_598, unassignedCents: 9_000 });
  });

  it('un gasto sin límite sale de lo que no estaba asignado', async () => {
    const c = await start();
    await c.setAll({ ...LIMITS, Juegos: 35_608 });
    await c.spend('Ropa', 4_000);
    expect(await c.shown()).toMatchObject({ remainingCents: 60_598, outsideCents: 4_000, unassignedCents: 6_000 });
  });

  it('pagar un pago fijo ya reservado no mueve el presupuesto', async () => {
    const c = await start({ fixedPayments: draftA.fixedPayments });
    const before = await c.shown();
    const payment = (await c.app.fixedPayments.listFixedPayments(c.id)).find((p) => p.name === 'Luz')!;
    const occurrence = (await c.app.fixedPayments.upcomingOccurrences(c.id)).find((o) => o.fixedPaymentId === payment.id && !o.paidDate)!;
    await c.app.movements.payOccurrence(c.id, occurrence, payment, occurrence.amountCents, 'EFECTIVO');
    const after = await c.shown();
    expect(after).toMatchObject({ availableCents: before.availableCents, spentCents: before.spentCents, unassignedCents: before.unassignedCents });
    expect(after.balanceCents).toBe(before.balanceCents - occurrence.amountCents);
  });

  it('borrar un gasto lo devuelve a las dos cuentas', async () => {
    const c = await start();
    await c.setAll(LIMITS);
    const before = await c.shown();
    const spent = await c.spend('Comida', 1_999);
    await c.app.movements.remove(c.id, spent.id);
    expect(await c.shown()).toEqual(before);
  });
});
