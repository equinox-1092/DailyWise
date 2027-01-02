/** Los límites de las categorías frente al dinero real: ahorro, pagos fijos, gastos y sueldo. */
import { assignableMoney, maxGoalCents } from '@/app/features/budget/domain/assignable';
import { limitLeft } from '@/app/features/categories/domain/limits';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const plain: SetupDraft = {
  ...draftA,
  fixedPayments: [],
  cushionCents: 0,
  openingBalanceCents: 10_000,
  savings: { mode: 'PORCENTAJE', value: 0 },
};
const start = async (draft: SetupDraft) => {
  const app = setupApp();
  const { id } = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(id, draft);
  const [food] = await app.categoryCatalog.listCategories(id);
  return { app, id, profile, food, money: () => app.budget.assignable(id, profile) };
};
const income = (cents: number, date: string) => ({ ...expense(cents, 0, date), type: 'INGRESO' as const, categoryId: null, necessity: null });

describe('lo más que puede ser la meta', () => {
  const pays = (payDays: number[], nextPayDate: string, amountCents = 123_000): Partial<SetupDraft> => ({ fixedIncome: { amountCents, frequency: payDays.length === 2 ? 'QUINCENAL' : 'MENSUAL', payDays, nextPayDate } });
  const limit = async ({ app, id, profile }: Awaited<ReturnType<typeof start>>, over = {}) => {
    const inputs = await app.budget.assignableInputs(id, profile);
    return maxGoalCents(profile, app.budget.today(), { ...inputs, month: { ...inputs.month, ...over } });
  };
  /** S/ 1,555.88 con el sueldo ya dentro y meta de S/ 900. */
  const paid = () => start({ ...plain, ...pays([30], '2026-12-30'), openingBalanceCents: 155_588, hasLastSalary: true, savings: { mode: 'MONTO', value: 90_000 } });

  it('lo gastado ya no se puede ahorrar', async () => {
    const c = await paid();
    expect(await limit(c)).toBe(123_000); // con todo el dinero, manda el ingreso
    await c.app.movements.add(c.id, expense(45_808, c.food.id));
    expect(await limit(c)).toBe(155_588 - 45_808);
    // Con S/ 1,097.80 y una meta de S/ 850 quedan S/ 247.80, y es lo mismo que dice la cuenta de Categorías.
    const inputs = await c.app.budget.assignableInputs(c.id, c.profile);
    const lower = { ...c.profile, savings: { mode: 'MONTO' as const, value: 85_000 } };
    expect((await limit(c))! - 85_000).toBe(24_780);
    expect(assignableMoney(lower, c.app.budget.today(), inputs).ownedCents).toBe(24_780);
  });

  it('apartar no cambia el tope, y lo ahorrado de antes que se cuenta lo sube', async () => {
    const c = await paid();
    await c.app.movements.add(c.id, expense(75_588, c.food.id));
    expect(await limit(c)).toBe(80_000);
    await c.app.savings.setAside(c.id, c.profile, 50_000);
    expect(await limit(c)).toBe(80_000);
    expect(await limit(c, { countedCents: 10_000 })).toBe(90_000);
  });

  it('deja aparte los pagos fijos y los imprevistos', async () => {
    const c = await start({ ...plain, ...pays([30], '2026-12-30'), openingBalanceCents: 100_000, hasLastSalary: true, cushionCents: 4_000, fixedPayments: draftA.fixedPayments });
    const { pendingUntil } = await c.app.budget.assignableInputs(c.id, c.profile);
    expect(pendingUntil[0]).toBeGreaterThan(0);
    expect(await limit(c)).toBe(100_000 - 4_000 - pendingUntil[0]);
  });

  it('antes de cobrar no hay tope: la meta es para el sueldo que viene', async () => {
    expect(await limit(await start({ ...plain, ...pays([30], '2026-12-30'), openingBalanceCents: 5_000, hasLastSalary: false }))).toBeNull();
  });

  it('con dos cobros al mes cuenta el que falta', async () => {
    const c = await start({ ...plain, ...pays([1, 20], '2026-12-20', 60_000), openingBalanceCents: 10_000, hasLastSalary: true });
    // Quedan S/ 100 del primero y llegan S/ 600 del segundo.
    expect(await limit(c)).toBe(70_000);
  });
});

describe('dinero que se puede repartir', () => {
  it('con ingreso variable y S/ 100, son S/ 100: el cobro estimado no cuenta', async () => {
    const { app, id, food, money } = await start({
      incomeType: 'VARIABLE',
      expenseStyle: 'FLUCTUANTES',
      variableIncome: { availableCents: 10_000, nextEstimatedDate: '2026-12-22', referenceMonthlyCents: 200_000, savingsPercent: 0 },
      fixedPayments: [],
      cushionCents: 0,
    });
    expect(await money()).toMatchObject({ maxCents: 10_000, thisMonthCents: 10_000, expectedCents: 0 });
    // Lo sugerido al empezar cabe en lo que hay, aunque el promedio al mes sea mayor.
    const limits = (await app.categoryCatalog.listCategories(id)).reduce((sum, c) => sum + c.monthlyBudgetCents, 0);
    expect(limits).toBe(10_000);
    // Un gasto dentro de su límite baja los dos lados igual.
    await app.movements.add(id, expense(2_000, food.id));
    expect((await money()).maxCents).toBe(8_000);
  });

  it('resta ahorro, pagos fijos y colchón como el monto del día', async () => {
    const { app, id, profile, money } = await start({ ...draftA, fixedIncome: { ...draftA.fixedIncome, payDays: [1], nextPayDate: '2027-01-01' } });
    const { budget } = await app.budget.home(id, profile);
    const now = await money();
    expect(now).toMatchObject({ maxCents: budget.freeCents, thisMonthCents: budget.freeCents, expectedCents: 0 });

    // Pagar lo reservado y apartar el ahorro que toca no cambian lo repartible; ahorrar de más, sí.
    await app.movements.add(id, income(300_000, '2026-12-16'));
    const paid = await money();
    expect(paid.maxCents).toBe(now.maxCents + 300_000 - 30_000);
    await app.savings.setAside(id, profile, 30_000);
    const light = (await app.fixedPayments.listFixedPayments(id)).find((p) => p.name === 'Luz')!;
    const occ = (await app.fixedPayments.upcomingOccurrences(id)).find((o) => o.fixedPaymentId === light.id && !o.paidDate)!;
    await app.movements.payOccurrence(id, occ, light, 12_000, 'EFECTIVO');
    expect((await money()).maxCents).toBe(paid.maxCents);
    await app.savings.setAside(id, profile, 5_000);
    expect((await money()).maxCents).toBe(paid.maxCents - 5_000);
    const { byCategory } = await app.movements.monthTotals(id, '2026-12');
    expect(byCategory.map((x) => x.spentCents - x.fixedCents)).toEqual([0]);
  });

  it('de un sueldo que llega el 30 solo cuentan sus 2 días de este mes', async () => {
    const { app, id, money } = await start(plain);
    // Del 30 de diciembre al 29 de enero hay 31 días.
    const share = Math.floor((300_000 * 2) / 31);
    expect(await money()).toMatchObject({ maxCents: 10_000 + share, thisMonthCents: 10_000 + share, expectedCents: share });
    // Ya cobrado, todo existe, pero para este mes solo toca lo de sus días.
    app.setDay('2026-12-30');
    await app.movements.add(id, income(300_000, '2026-12-30'));
    expect(await money()).toMatchObject({ maxCents: 310_000, thisMonthCents: Math.floor((310_000 * 2) / 31), expectedCents: 0 });
  });

  it('un sueldo por registrar no se reparte hasta que llega', async () => {
    const { app, id, money } = await start(plain);
    app.setDay('2026-12-30');
    const due = await money();
    expect(due).toMatchObject({ maxCents: 10_000, expectedCents: 0, salaryDue: true });
    await app.movements.add(id, income(300_000, '2026-12-30'));
    expect(await money()).toMatchObject({ maxCents: 310_000, salaryDue: false });
  });

  it('si falta dinero ahora, sale del próximo sueldo', async () => {
    const { money } = await start({ ...plain, cushionCents: 40_000 });
    expect(await money()).toMatchObject({ maxCents: Math.floor((270_000 * 2) / 31), thisMonthCents: Math.floor((270_000 * 2) / 31), expectedCents: Math.floor((270_000 * 2) / 31) });
  });

  it('la cuenta que se muestra siempre suma lo repartible, también si falta dinero', async () => {
    for (const cushionCents of [0, 5_000, 40_000]) {
      const { money } = await start({ ...plain, openingBalanceCents: 30_000, alreadySavedCents: 4_000, cushionCents });
      const { parts: p, ownedCents, maxCents, expectedCents } = await money();
      expect(p).toMatchObject({ balanceCents: 30_000, savedCents: 4_000, cushionCents });
      expect(p.balanceCents - p.savedCents - p.pendingSavingsCents - p.pendingPaymentsCents - p.cushionCents).toBe(ownedCents);
      expect(expectedCents).toBeGreaterThan(0);
      if (ownedCents >= 0) expect(ownedCents + expectedCents).toBe(maxCents);
    }
  });

  it('subir la meta de ahorro baja lo repartible en lo mismo, igual al probarla que al guardarla', async () => {
    const { app, id, profile } = await start({ ...plain, openingBalanceCents: 300_000, hasLastSalary: true, fixedIncome: { ...draftA.fixedIncome, payDays: [1], nextPayDate: '2027-01-01' } });
    const inputs = await app.budget.assignableInputs(id, profile);
    const at = (value: number) => assignableMoney({ ...profile, savings: { mode: 'PORCENTAJE', value } }, app.budget.today(), inputs).maxCents;
    expect([at(0), at(1_000), at(3_000)]).toEqual([300_000, 270_000, 210_000]);
    const next = await app.onboarding.changeProfile(id, profile, { ...profileToDraft(profile, app.budget.today()), savings: { mode: 'PORCENTAJE', value: 3_000 } });
    expect((await app.budget.assignable(id, next)).maxCents).toBe(210_000);
  });

  it('cambia varios límites o ninguno, y no toca los de otra cuenta', async () => {
    const { app, id, food } = await start(plain);
    const beto = await app.auth.register('beto', 'clave1234');
    await expect(app.categoryCatalog.setLimits(beto.id, [{ id: food.id, monthlyBudgetCents: 1 }])).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });
    await expect(app.categoryCatalog.setLimits(id, [{ id: food.id, monthlyBudgetCents: 1 }, { id: 99_999, monthlyBudgetCents: 1 }])).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });
    const [same] = await app.categoryCatalog.listCategories(id);
    expect(same.monthlyBudgetCents).toBe(food.monthlyBudgetCents);
    expect(limitLeft({ monthlyBudgetCents: 0, spentCents: 500 })).toBe(0);
  });
});
