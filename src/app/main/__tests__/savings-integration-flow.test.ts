/** Escenarios obligatorios del pedido de integración entre ingresos, gastos, ahorro y presupuesto (B a I). El A está en monthly-budget-flow. */
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import type { LocalDate } from '@/app/shared/domain/calendar';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

/** S/ 1,230 al mes, 20 % de ahorro y S/ 850 ya ahorrados. Empieza con S/ 2,000 en total. */
const draft: SetupDraft = {
  ...draftA,
  fixedIncome: { amountCents: 123_000, frequency: 'MENSUAL', payDays: [5], nextPayDate: '2027-01-05' },
  savings: { mode: 'PORCENTAJE', value: 2_000 },
  fixedPayments: [],
  cushionCents: 0,
  openingBalanceCents: 200_000,
  alreadySavedCents: 85_000,
  hasLastSalary: false,
};

const start = async (d: SetupDraft = draft, day: LocalDate = '2026-12-20') => {
  const app = setupApp();
  app.setDay(day);
  const { id } = await app.auth.register('ana', 'clave1234');
  let profile: FinancialProfile = await app.onboarding.completeSetup(id, d);
  const [food] = await app.categoryCatalog.listCategories(id);
  const income = (cents: number, date: LocalDate, isSalary: boolean | null = null) => ({ ...expense(cents, 0, date), type: 'INGRESO' as const, categoryId: null, necessity: null, isSalary });
  return {
    app,
    id,
    food,
    get profile() {
      return profile;
    },
    change: async (savings: SetupDraft['savings']) => {
      profile = await app.onboarding.changeProfile(id, profile, { ...profileToDraft(profile, app.budget.today()), savings });
    },
    home: () => app.budget.home(id, profile),
    history: () => app.budget.savingsHistory(id, profile),
    money: () => app.budget.assignable(id, profile),
    spend: (cents: number, date: LocalDate) => app.movements.add(id, expense(cents, food.id, date)),
    earn: (cents: number, date: LocalDate, isSalary: boolean | null = null, key?: string) => app.movements.add(id, income(cents, date, isSalary), key),
    save: (cents: number, key?: string) => app.savings.setAside(id, profile, cents, key),
  };
};

describe('B: mes nuevo', () => {
  it('ahorra el 20 % del sueldo nuevo, nunca de lo que ya tenía', async () => {
    const c = await start();
    c.app.setDay('2027-01-05');
    expect((await c.home()).savings).toMatchObject({ totalSavedCents: 85_000, pendingNowCents: 0 });
    await c.earn(123_000, '2027-01-05');
    expect((await c.home()).savings).toMatchObject({ totalSavedCents: 85_000, pendingNowCents: 24_600, monthTargetCents: 24_600 });
    await c.save(24_600, 'enero');
    expect((await c.home()).savings).toMatchObject({ totalSavedCents: 109_600, pendingNowCents: 0 });
    expect((await c.history()).at(-1)).toMatchObject({ month: '2027-01', incomeCents: 123_000, appliedBp: 2_000, plannedCents: 24_600, extraCents: 0, totalCents: 109_600 });
  });
});

describe('C: dos ingresos en el mismo mes', () => {
  it('pide el porcentaje de los dos, una sola vez cada uno', async () => {
    const c = await start();
    c.app.setDay('2027-01-05');
    await c.earn(123_000, '2027-01-05');
    await c.save(24_600, 'a');
    c.app.setDay('2027-01-15');
    await c.earn(50_000, '2027-01-15', false);
    expect((await c.home()).savings).toMatchObject({ monthTargetCents: 34_600, pendingNowCents: 10_000 });
    await c.home(); // abrir la app otra vez no vuelve a pedirlo
    await c.save(10_000, 'b');
    expect((await c.home()).savings).toMatchObject({ totalSavedCents: 119_600, pendingNowCents: 0, setAsideThisMonthCents: 34_600 });
  });

  it('con un monto fijo, un segundo ingreso no agranda la meta', async () => {
    const c = await start({ ...draft, savings: { mode: 'MONTO', value: 30_000 } });
    c.app.setDay('2027-01-05');
    await c.earn(123_000, '2027-01-05');
    await c.earn(50_000, '2027-01-05', false);
    expect((await c.home()).savings).toMatchObject({ monthTargetCents: 30_000, pendingNowCents: 30_000 });
  });

  it('un préstamo recibido no es un ingreso: no se ahorra de él', async () => {
    const c = await start();
    c.app.setDay('2027-01-05');
    await c.earn(123_000, '2027-01-05');
    await c.app.debts.save(c.id, null, { direction: 'DEBO', person: 'Luis', amountCents: 50_000, dueDate: null, movesCash: true }, 'p');
    expect((await c.home()).savings).toMatchObject({ pendingNowCents: 24_600, incomeThisMonthCents: 123_000 });
  });

  it('borrar el segundo ingreso quita lo que pedía', async () => {
    const c = await start();
    c.app.setDay('2027-01-05');
    await c.earn(123_000, '2027-01-05');
    const extra = await c.earn(50_000, '2027-01-05', false);
    await c.app.movements.remove(c.id, extra.id);
    expect((await c.home()).savings.pendingNowCents).toBe(24_600);
  });

  it('los meses cerrados antes de esta regla no piden nada atrasado', async () => {
    const c = await start({ ...draft, fixedIncome: { amountCents: 123_000, frequency: 'MENSUAL', payDays: [5], nextPayDate: '2026-12-05' } }, '2026-12-01');
    c.app.setDay('2026-12-05');
    await c.earn(123_000, '2026-12-05');
    await c.earn(50_000, '2026-12-05', false);
    await c.save(24_600, 'd');
    c.app.setDay('2027-01-04');
    expect((await c.home()).savings).toMatchObject({ pendingNowCents: 0, carriedCents: 0 });
  });
});

describe('D: cambio de mes', () => {
  it('conserva el ahorro, cierra el historial y no repite operaciones', async () => {
    const c = await start();
    c.app.setDay('2027-01-05');
    await c.earn(123_000, '2027-01-05');
    await c.save(24_600, 'a');
    c.app.setDay('2027-02-03');
    for (let i = 0; i < 3; i += 1) await c.home();
    expect((await c.home()).savings).toMatchObject({ totalSavedCents: 109_600, setAsideThisMonthCents: 0, pendingNowCents: 0 });
    const periods = await c.history();
    expect(periods.map((p) => [p.month, p.netCents, p.totalCents, p.operations.length])).toEqual([
      ['2026-12', 0, 85_000, 0],
      ['2027-01', 24_600, 109_600, 1],
      ['2027-02', 0, 109_600, 0],
    ]);
  });
});

describe('E: retiro parcial', () => {
  it('baja el ahorro, vuelve al disponible y no cuenta como ingreso', async () => {
    const c = await start();
    c.app.setDay('2027-01-05');
    await c.earn(123_000, '2027-01-05');
    await c.save(24_600, 'a');
    const before = [await c.home(), await c.money()] as const;
    await c.app.savings.withdraw(c.id, 20_000, 'r');
    const after = [await c.home(), await c.money()] as const;
    expect(after[0].savings.totalSavedCents).toBe(before[0].savings.totalSavedCents - 20_000);
    expect(after[0].balanceCents).toBe(before[0].balanceCents);
    expect(after[1].availableCents).toBe(before[1].availableCents + 20_000);
    expect(after[0].budget.budgetCents).toBeGreaterThan(before[0].budget.budgetCents);
    expect(after[0].savings).toMatchObject({ incomeThisMonthCents: 123_000, monthTargetCents: 24_600, pendingNowCents: 0 });
    expect((await c.history()).at(-1)).toMatchObject({ withdrawnCents: 20_000, netCents: 4_600, totalCents: 89_600 });
  });
});

describe('F: cambiar límites', () => {
  it('cambia lo que falta asignar y no toca el ahorro', async () => {
    const c = await start();
    const before = [await c.home(), await c.money()] as const;
    await c.app.categoryCatalog.saveCategory(c.id, c.food.id, { ...c.food, monthlyBudgetCents: 40_000 });
    expect((await c.home()).savings).toEqual(before[0].savings);
    expect(await c.money()).toEqual(before[1]);
  });
});

describe('G: todo se refleja al momento', () => {
  it('ingreso, gasto, ahorro, retiro, porcentaje y pagos cambian las cifras el mismo día', async () => {
    const c = await start();
    c.app.setDay('2027-01-05');
    const read = async () => {
      const [home, money] = [await c.home(), await c.money()];
      return { limit: home.budget.budgetCents, left: home.remainingCents, balance: home.balanceCents, saved: home.savings.totalSavedCents, pending: home.savings.pendingNowCents, available: money.availableCents };
    };
    const first = await read();
    await c.earn(123_000, '2027-01-05');
    const paid = await read();
    expect(paid.balance).toBe(first.balance + 123_000);
    expect(paid.available).toBe(first.available + 123_000 - 24_600);
    expect(paid.limit).toBeGreaterThan(first.limit);

    const lunch = await c.spend(2_000, '2027-01-05');
    const spent = await read();
    expect(spent).toMatchObject({ limit: paid.limit, left: paid.left - 2_000, balance: paid.balance - 2_000, available: paid.available - 2_000 });
    await c.app.movements.update(c.id, lunch.id, expense(3_000, c.food.id, '2027-01-05'));
    expect(await read()).toMatchObject({ limit: paid.limit, left: paid.left - 3_000, balance: paid.balance - 3_000 });
    await c.app.movements.remove(c.id, lunch.id);
    expect(await read()).toEqual(paid);

    // Apartar lo reservado no cambia lo que se puede gastar; una parte extra, sí.
    await c.save(24_600, 'a');
    expect(await read()).toEqual({ ...paid, saved: paid.saved + 24_600, pending: 0 });
    await c.save(50_000, 'b');
    const extra = await read();
    expect(extra.available).toBe(paid.available - 50_000);
    await c.app.savings.withdraw(c.id, 50_000, 'r');
    expect(await read()).toEqual({ ...paid, saved: paid.saved + 24_600, pending: 0 });

    // Un retiro usa primero el ahorro antiguo: se deshacen los dos para quedar solo con lo del mes.
    for (const key of ['r', 'b']) await c.app.savings.undo(c.id, c.profile, key);
    await c.change({ mode: 'PORCENTAJE', value: 3_000 });
    expect(await read()).toMatchObject({ pending: 12_300, available: paid.available - 12_300 });

    await c.app.fixedPayments.saveFixedPayment(c.id, null, { name: 'Luz', amountCents: 10_000, categoryId: c.food.id, dueDay: 20, remindDaysBefore: 0, frequency: 'MENSUAL', anchorDate: null, endDate: null });
    const reserved = await read();
    expect(reserved.available).toBe(paid.available - 12_300 - 10_000);
    const due = (await c.app.fixedPayments.upcomingOccurrences(c.id)).find((o) => !o.paidDate)!;
    await c.app.movements.payOccurrence(c.id, due, { name: 'Luz', categoryId: c.food.id }, 10_000, 'EFECTIVO');
    expect(await read()).toEqual({ ...reserved, balance: reserved.balance - 10_000 });
  });

  it('una compra con tarjeta baja lo de hoy una sola vez', async () => {
    const c = await start();
    await c.app.cards.save(c.id, null, { name: 'Visa', closingDay: 22, dueDay: 2, openingCents: 0 });
    const [card] = await c.app.cards.list(c.id);
    const before = await c.home();
    await c.app.movements.add(c.id, { ...expense(5_000, c.food.id, '2026-12-20'), paymentMethod: 'CREDITO', cardId: card.id });
    const after = await c.home();
    expect(after.budget.budgetCents).toBe(before.budget.budgetCents);
    expect(after.remainingCents).toBe(before.remainingCents - 5_000);
  });

  it('el orden de las operaciones no cambia el resultado', async () => {
    const run = async (order: ('earn' | 'save' | 'spend')[]) => {
      const c = await start();
      await c.home();
      const steps = { earn: () => c.earn(40_000, '2026-12-20'), save: () => c.save(30_000, 's'), spend: () => c.spend(1_500, '2026-12-20') };
      for (const step of order) {
        await steps[step]();
        await c.home();
      }
      const { budget, remainingCents, surplusCents } = await c.home();
      return [budget.budgetCents, remainingCents, surplusCents];
    };
    const one = await run(['earn', 'save', 'spend']);
    expect(await run(['spend', 'save', 'earn'])).toEqual(one);
    expect(await run(['save', 'earn', 'spend'])).toEqual(one);
  });
});

describe('H: persistencia', () => {
  it('un respaldo restaurado en otro teléfono da el mismo ahorro, historial y objetivo', async () => {
    const c = await start();
    c.app.setDay('2027-01-05');
    await c.earn(123_000, '2027-01-05');
    await c.save(24_600, 'a');
    const profile = await c.app.budget.setSavingsTotal(c.id, c.profile, 500_000);
    expect((await c.app.budget.loadProfile(c.id))?.savingsTotalCents).toBe(500_000);
    const before = [(await c.home()).savings, await c.history()];

    const other = setupApp();
    other.setDay('2027-01-05');
    const { id } = await other.auth.register('ana', 'clave1234');
    const restored = await other.backup.restore(id, JSON.stringify(await c.app.backup.build(c.id)));
    expect(restored).toEqual(profile);
    const ids = (periods: unknown) => JSON.parse(JSON.stringify(periods, (k, v) => (k === 'id' ? undefined : v)));
    expect([(await other.budget.home(id, restored)).savings, ids(await other.budget.savingsHistory(id, restored))]).toEqual([before[0], ids(before[1])]);
  });

  it('cambiar la meta del mes conserva el objetivo total', async () => {
    const c = await start();
    const profile = await c.app.budget.setSavingsTotal(c.id, c.profile, 500_000);
    const next = await c.app.onboarding.changeProfile(c.id, profile, { ...profileToDraft(profile, '2026-12-20'), savings: { mode: 'PORCENTAJE', value: 1_000 } });
    expect(next.savingsTotalCents).toBe(500_000);
    expect((await c.app.budget.setSavingsTotal(c.id, next, null)).savingsTotalCents).toBeUndefined();
  });
});

describe('I: reintentos', () => {
  it('repetir la misma operación no la guarda dos veces', async () => {
    const c = await start();
    c.app.setDay('2027-01-05');
    await Promise.all([c.earn(123_000, '2027-01-05', null, 'sueldo'), c.earn(123_000, '2027-01-05', null, 'sueldo')]);
    await Promise.all([c.save(24_600, 'a'), c.save(24_600, 'a')]);
    await Promise.all([c.app.savings.withdraw(c.id, 1_000, 'r'), c.app.savings.withdraw(c.id, 1_000, 'r')]);
    const { savings, balanceCents } = await c.home();
    expect(balanceCents).toBe(323_000);
    expect(savings.totalSavedCents).toBe(85_000 + 24_600 - 1_000);
    expect((await c.history()).at(-1)!.operations).toHaveLength(2);
  });

  it('si algo falla a la mitad, no queda guardada ninguna parte', async () => {
    const c = await start();
    const before = [await c.home(), await c.history()];
    await expect(c.save(999_999_99, 'x')).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
    await expect(c.app.savings.withdraw(c.id, 90_000, 'y')).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
    expect([await c.home(), await c.history()]).toEqual(before);
  });
});

describe('historial', () => {
  it('separa la meta, lo adicional, los retiros y las metas con nombre', async () => {
    const c = await start();
    await c.app.goals.save(c.id, null, { name: 'Viaje', targetCents: 50_000 });
    const [goal] = await c.app.goals.list(c.id, c.profile);
    c.app.setDay('2027-01-05');
    await c.earn(123_000, '2027-01-05');
    await c.save(30_000, 'a');
    await c.app.goals.contribute(c.id, c.profile, goal.id, 7_000, 'g');
    await c.app.savings.withdraw(c.id, 2_000, 'r');
    const now = (await c.history()).at(-1)!;
    expect(now).toMatchObject({ plannedCents: 24_600, extraCents: 12_400, withdrawnCents: 2_000, netCents: 35_000, totalCents: 120_000 });
    expect(now.operations.map((o) => [o.kind, o.amountCents, o.goalName])).toEqual([
      ['RETIRO', -2_000, null],
      ['ADICIONAL', 7_000, 'Viaje'],
      ['MIXTO', 30_000, null],
    ]);
    expect(now.totalCents).toBe((await c.home()).savings.totalSavedCents);
  });

  it('cambiar el porcentaje no reescribe los meses cerrados', async () => {
    const c = await start();
    c.app.setDay('2027-01-05');
    await c.earn(123_000, '2027-01-05');
    await c.save(24_600, 'a');
    c.app.setDay('2027-02-05');
    await c.earn(123_000, '2027-02-05');
    await c.change({ mode: 'PORCENTAJE', value: 5_000 });
    const [, january, february] = await c.history();
    expect(january).toMatchObject({ appliedBp: 2_000, targetCents: 24_600, plannedCents: 24_600, extraCents: 0 });
    expect(february).toMatchObject({ appliedBp: 5_000, targetCents: 61_500 });
  });
});
