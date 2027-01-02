/**
 * Casos de la auditoría de la versión 1.16.14 (AUD-001 a AUD-018). Cada uno se reprodujo antes de corregirlo, salvo el 018, que era un
 * riesgo. El 017 (cifrado) se prueba en `encrypted-file.test.ts`.
 */
import { payDatesBetween } from '@/app/features/budget/domain/financial-profile';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import { addDays, type LocalDate } from '@/app/shared/domain/calendar';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const plain: SetupDraft = { ...draftA, fixedPayments: [], cushionCents: 0, savings: { mode: 'PORCENTAJE', value: 0 }, openingBalanceCents: 20_000 };
const variable = (availableCents: number, nextEstimatedDate: string | null = null): SetupDraft => ({
  incomeType: 'VARIABLE',
  expenseStyle: 'FLUCTUANTES',
  variableIncome: { availableCents, nextEstimatedDate, referenceMonthlyCents: 200_000, savingsPercent: 0 },
  fixedPayments: [],
  cushionCents: 0,
});
const rent = (dueDay: number, amountCents = 80_000) => ({ name: 'Alquiler', amountCents, dueDay, categoryName: 'Otros', paidThisPeriod: true });
const start = async (draft: SetupDraft, day = '2026-12-16') => {
  const app = setupApp();
  app.setDay(day);
  const { id } = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(id, draft);
  const [food] = await app.categoryCatalog.listCategories(id);
  return {
    app,
    id,
    profile,
    food,
    home: () => app.budget.home(id, profile),
    spend: (cents: number, date: LocalDate) => app.movements.add(id, expense(cents, food.id, date)),
    earn: (cents: number, date: LocalDate) => app.movements.add(id, { ...expense(cents, 0, date), type: 'INGRESO', categoryId: null, necessity: null }),
    streak: () => app.streaks.summary(id, profile),
  };
};

describe('monto del día', () => {
  it.each(['2026-12-27', '2026-12-28', '2026-12-29'])('001: el sueldo que llega el %s se reparte hasta el cobro siguiente', async (arrives) => {
    const { app, id, profile, home, earn } = await start(plain);
    app.setDay(arrives);
    await home();
    await earn(300_000, arrives);
    // Cuenta ese mismo día, y no se ofrece todo.
    expect((await home()).budget.budgetCents).toBeLessThanOrEqual(10_000);
    app.setDay('2026-12-29');
    const { budget, salaryDue } = await home();
    expect(budget).toMatchObject({ windowEnd: '2027-01-29', daysToCover: 32, budgetCents: 10_000 });
    expect(salaryDue).toBeNull();
    expect((await app.budget.canIAfford(id, profile, 250_000)).light).not.toBe('VERDE');
    app.setDay('2026-12-30');
    expect((await home()).salaryDue).toBeNull();
  });

  it('002: con ingreso variable, el monto no salta a fin de mes ni la víspera del cobro estimado', async () => {
    const { app, home } = await start(variable(160_000));
    const seen: number[] = [];
    for (const day of ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']) {
      app.setDay(day);
      seen.push((await home()).budget.budgetCents);
    }
    expect(new Set(seen)).toEqual(new Set([5_333]));
    const estimated = await start(variable(70_000, '2026-12-17'));
    expect((await estimated.home()).budget.budgetCents).toBe(10_000);
  });

  it('003: el día de cobro no anuncia que falta dinero, y al registrar el sueldo cuenta hoy', async () => {
    const { app, home, earn, spend, streak } = await start({ ...plain, openingBalanceCents: 5_000, fixedPayments: [rent(5)] });
    app.setDay('2026-12-30');
    const before = await home();
    expect(before.budget.shortfallCents).toBe(0);
    expect(before.salaryDue).toMatchObject({ date: '2026-12-30' });
    const salary = await earn(300_000, '2026-12-30');
    await spend(1_500, '2026-12-30');
    const after = await home();
    expect(after.budget).toMatchObject({ salaryCents: 300_000, budgetCents: Math.floor((305_000 - 80_000) / 31) });
    expect(after.status.light).toBe('VERDE');
    app.setDay('2026-12-31');
    expect((await streak()).thisMonth.at(-1)).toMatchObject({ date: '2026-12-30', outcome: 'CUMPLIDO' });
    expect(salary.id).toBeGreaterThan(0);
  });

  it('003: anotar el sueldo al día siguiente, con su fecha, también arregla el día de cobro', async () => {
    const { app, home, earn, spend, streak } = await start({ ...plain, openingBalanceCents: 5_000 });
    app.setDay('2026-12-30');
    await home();
    await spend(1_500, '2026-12-30');
    app.setDay('2026-12-31');
    await earn(300_000, '2026-12-30');
    expect((await streak()).thisMonth.at(-1)?.outcome).toBe('CUMPLIDO');
  });

  it('003: borrar el sueldo devuelve el monto de antes, y otro ingreso también cuenta hoy', async () => {
    const { app, id, home, earn } = await start({ ...plain, openingBalanceCents: 5_000 });
    app.setDay('2026-12-30');
    const empty = (await home()).budget.budgetCents;
    await earn(2_000, '2026-12-30');
    const before = (await home()).budget.budgetCents;
    expect(before).toBeGreaterThan(empty);
    const salary = await earn(300_000, '2026-12-30');
    expect((await home()).budget.budgetCents).toBeGreaterThan(before);
    await app.movements.remove(id, salary.id);
    expect((await home()).budget.budgetCents).toBe(before);
  });

  it('004: un alquiler mayor que el sueldo semanal se junta poco a poco, y la meta del mes se puede cumplir', async () => {
    const { app, id, profile, food, home, earn, spend, streak } = await start(
      { ...draftA, fixedIncome: { amountCents: 70_000, frequency: 'SEMANAL', payDays: [], nextPayDate: '2027-12-10' }, openingBalanceCents: 200_000, hasLastSalary: false },
      '2027-12-04',
    );
    const pays = new Set(payDatesBetween(profile.fixedIncome!.schedule, '2027-12-04', '2028-05-03'));
    for (let day = '2027-12-04'; day <= '2028-05-03'; day = addDays(day, 1)) {
      app.setDay(day);
      if (pays.has(day)) await earn(70_000, day);
      const { remainingCents, budget } = await home();
      expect([day, budget.shortfallCents]).toEqual([day, 0]);
      for (const o of await app.fixedPayments.upcomingOccurrences(id)) {
        if (!o.paidDate && o.dueDate <= day) await app.movements.payOccurrence(id, o, { name: o.name, categoryId: food.id }, o.amountCents, 'EFECTIVO');
      }
      if (remainingCents > 0) await spend(remainingCents, day);
      const { pendingNowCents } = (await home()).savings;
      if (pendingNowCents > 0) await app.savings.setAside(id, profile, pendingNowCents);
      expect(await app.savings.spendable(id, profile)).toBeGreaterThanOrEqual(5_000); // el colchón, intacto
    }
    expect((await streak()).monthly.current).toBe(4);
  }, 30_000);

  it('005: "Te queda hoy" nunca pasa del dinero libre', async () => {
    const aside = await start({ ...plain, openingBalanceCents: 70_000 });
    expect((await aside.home()).remainingCents).toBe(5_000);
    await aside.app.savings.setAside(aside.id, aside.profile, 70_000);
    expect(await aside.home()).toMatchObject({ remainingCents: 0, limitedByMoney: true });
    expect((await aside.app.budget.forecast(aside.id, aside.profile, 1))[0].cents).toBe(0);

    const lent = await start({ ...plain, openingBalanceCents: 70_000 });
    await lent.home();
    await lent.app.debts.save(lent.id, null, { direction: 'ME_DEBEN', person: 'Luis', amountCents: 70_000, dueDate: null, movesCash: true });
    expect((await lent.home()).remainingCents).toBe(0);

    const late = await start({ ...plain, openingBalanceCents: 70_000 });
    late.app.setDay('2026-12-17');
    await late.home();
    await late.spend(69_000, '2026-12-16');
    // Quedan S/ 10 para 13 días: lo anotado con fecha de ayer también baja lo de hoy al momento.
    expect((await late.home()).remainingCents).toBe(Math.floor(1_000 / 13));
  });

  it('006: los pagos de los meses en que no se abrió la app se siguen debiendo', async () => {
    const { app, id, home } = await start({ ...plain, fixedPayments: [rent(5)] });
    await home();
    app.setDay('2027-05-20');
    await home();
    const due = (await app.fixedPayments.upcomingOccurrences(id)).filter((o) => !o.paidDate && o.dueDate <= '2027-05-20').map((o) => o.dueDate);
    expect(due).toEqual(['2027-01-05', '2027-02-05', '2027-03-05', '2027-04-05', '2027-05-05']);
  });
});

describe('ahorro', () => {
  it('007: apartar siempre baja lo que falta, antes o después de retirar ahorro antiguo', async () => {
    const run = async (steps: ('retira' | 'aparta')[]) => {
      const { app, id, profile, home, earn } = await start({ ...plain, openingBalanceCents: 140_000, alreadySavedCents: 50_000, savings: { mode: 'PORCENTAJE', value: 1_000 }, hasLastSalary: false });
      await earn(300_000, '2026-12-16');
      for (const step of steps) await (step === 'retira' ? app.savings.withdraw(id, 40_000) : app.savings.setAside(id, profile, 10_000));
      const { savings } = await home();
      return [savings.setAsideThisMonthCents, savings.pendingNowCents, savings.grewThisMonthCents];
    };
    expect(await run(['retira', 'aparta'])).toEqual([10_000, 20_000, -30_000]);
    expect(await run(['aparta', 'retira'])).toEqual([10_000, 20_000, -30_000]);
  });

  it('007: deshacer borra la operación, y no se puede si ese dinero ya se gastó', async () => {
    const { app, id, profile, home, spend } = await start({ ...plain, openingBalanceCents: 10_000, alreadySavedCents: 6_000 });
    await app.savings.setAside(id, profile, 1_000, 'a');
    await app.savings.undo(id, profile, 'a');
    expect((await home()).savings).toMatchObject({ setAsideThisMonthCents: 0, generalCents: 6_000 });
    await app.savings.withdraw(id, 6_000, 'r');
    await spend(9_000, '2026-12-16');
    await expect(app.savings.undo(id, profile, 'r')).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
    expect((await home()).savings.generalCents).toBe(0);
  });

  it('008: un sueldo que ya estaba en el saldo inicial no exige ahorrar dos veces', async () => {
    const { home, earn } = await start({
      ...plain, openingBalanceCents: 120_000, hasLastSalary: true, savings: { mode: 'PORCENTAJE', value: 1_000 },
      fixedIncome: { amountCents: 120_000, frequency: 'QUINCENAL', payDays: [15, 31], nextPayDate: '2026-12-31' },
    });
    const before = await home();
    expect(before.savings.pendingNowCents).toBe(12_000);
    await earn(120_000, '2026-12-15');
    const after = await home();
    expect(after.savings.pendingNowCents).toBe(12_000);
    expect(after.balanceCents).toBe(before.balanceCents);
  });

  it('009: un sueldo adelantado no se reparte dos veces entre las categorías', async () => {
    const { app, id, profile, earn } = await start({ ...plain, openingBalanceCents: 0 });
    app.setDay('2026-12-28');
    await earn(300_000, '2026-12-28');
    expect(await app.budget.assignable(id, profile)).toMatchObject({ maxCents: 300_000 });
  });
});

describe('rachas', () => {
  it('010: anotar un céntimo días después no rescata un día perdido; al día siguiente sí se puede anotar', async () => {
    const { app, spend, streak } = await start({ ...plain, openingBalanceCents: 140_000 }, '2026-12-01');
    await spend(100, '2026-12-01');
    app.setDay('2026-12-08');
    for (const day of ['2026-12-05', '2026-12-06', '2026-12-07']) await spend(1, day);
    const { thisMonth, current } = await streak();
    expect(thisMonth.slice(4).map((d) => d.outcome)).toEqual(['SIN_REGISTRO', 'SIN_REGISTRO', 'CUMPLIDO']);
    expect(current).toBe(1);
  });

  it('011: cambiar el perfil no salva un día excedido', async () => {
    const { app, id, profile, home, spend } = await start({ ...plain, openingBalanceCents: 140_000 });
    app.setDay('2026-12-17');
    const { budget } = await home();
    await spend(budget.budgetCents * 2, '2026-12-17');
    const weekly = await app.onboarding.changeProfile(id, profile, { ...profileToDraft(profile, '2026-12-17'), fixedIncome: { amountCents: 300_000, frequency: 'SEMANAL', payDays: [], nextPayDate: '2026-12-18' } });
    // El monto nuevo sí se ve, pero la racha recuerda el menor.
    expect((await app.budget.home(id, weekly)).budget.budgetCents).toBeGreaterThan(budget.budgetCents * 2);
    app.setDay('2026-12-18');
    expect((await app.streaks.summary(id, weekly)).thisMonth.at(-1)?.outcome).toBe('EXCEDIDO');
  });

  it('012: hasta el día 2 se puede completar el mes anterior; el 3 ya cerró', async () => {
    const { app, id, profile, earn, spend, streak } = await start({ ...plain, openingBalanceCents: 140_000, savings: { mode: 'PORCENTAJE', value: 1_000 }, hasLastSalary: false }, '2026-12-01');
    await earn(300_000, '2026-12-01');
    app.setDay('2027-01-01');
    expect(await streak()).toMatchObject({ completing: { month: '2026-12', missingCents: 30_000 }, monthly: { current: 0 } });
    await spend(500, '2026-12-31');
    expect((await app.streaks.monthDays(id, profile, '2026-12')).at(-1)?.outcome).toBe('CUMPLIDO');
    await app.savings.setAsideForLastMonth(id, profile, 30_000);
    expect(await streak()).toMatchObject({ completing: null, monthly: { current: 1, lastOutcome: 'CUMPLIDO' } });
    app.setDay('2027-01-03');
    await expect(app.savings.setAsideForLastMonth(id, profile, 100)).rejects.toMatchObject({ code: 'FECHA_PASADA' });
    await streak();
    expect(await app.db.getAllAsync('SELECT month FROM month_closures')).toEqual([{ month: '2026-12' }]);
    // Enero sin ahorrar: el 1 y 2 de febrero la racha de 1 mes sigue a la vista; el 3 se corta.
    app.setDay('2027-01-05');
    await earn(300_000, '2027-01-05');
    app.setDay('2027-02-02');
    expect(await streak()).toMatchObject({ completing: { month: '2027-01' }, monthly: { current: 1, lastMonth: '2026-12' } });
    app.setDay('2027-02-03');
    expect(await streak()).toMatchObject({ completing: null, monthly: { current: 0, lastOutcome: 'NO_CUMPLIDO' } });
  });

  it('016: ni adelantando el reloj varias veces se vuelve a un día anterior al último usado; corregirlo sí se puede', async () => {
    const { app, id, streak } = await start(plain, '2026-12-01');
    await streak();
    app.setDay('2026-12-05');
    await streak();
    for (const day of ['2027-01-05', '2027-02-04', '2027-03-06']) {
      app.setDay(day);
      await streak();
    }
    app.setDay('2026-12-03');
    await expect(app.streaks.confirmNoSpendToday(id)).rejects.toMatchObject({ code: 'FECHA_ATRASADA' });
    app.setDay('2026-12-06');
    await expect(app.streaks.confirmNoSpendToday(id)).resolves.toBeUndefined();
  });
});

describe('avisos y repeticiones', () => {
  it('013: el aviso de categoría no cuenta los pagos fijos', async () => {
    const { app, id, profile, spend, home } = await start({ ...plain, openingBalanceCents: 300_000 });
    const [food] = await app.categoryCatalog.listCategories(id);
    await app.categoryCatalog.setLimits(id, [{ id: food.id, monthlyBudgetCents: 10_000 }]);
    await app.fixedPayments.saveFixedPayment(id, null, { name: 'Alquiler', amountCents: 80_000, categoryId: food.id, dueDay: 20, remindDaysBefore: 1 });
    await home();
    const [occurrence] = await app.fixedPayments.upcomingOccurrences(id);
    await app.movements.payOccurrence(id, occurrence, { name: 'Alquiler', categoryId: food.id }, 80_000, 'EFECTIVO');
    await spend(9_000, '2026-12-16');
    expect((await app.budget.afterExpense(id, profile, food.id, 9_000)).overCategory).toBe(false);
    await spend(2_000, '2026-12-16');
    expect((await app.budget.afterExpense(id, profile, food.id, 2_000)).overCategory).toBe(true);
  });

  it('015: el mismo toque dos veces no aporta, retira ni paga dos veces', async () => {
    const { app, id, profile } = await start({ ...plain, openingBalanceCents: 140_000 });
    const twice = (run: () => Promise<unknown>) => Promise.all([run(), run()]);
    await app.goals.save(id, null, { name: 'Viaje', targetCents: 100_000 });
    const goal = async () => (await app.goals.list(id))[0];
    await twice(async () => app.goals.contribute(id, profile, (await goal()).id, 5_000, 'g1'));
    await twice(async () => app.goals.withdraw(id, (await goal()).id, 1_000, 'g2'));
    expect((await goal()).savedCents).toBe(4_000);

    await app.debts.save(id, null, { direction: 'DEBO', person: 'Luis', amountCents: 20_000, dueDate: null, movesCash: true });
    const [debt] = await app.debts.list(id);
    const paid = await twice(() => app.debts.pay(id, debt.id, 15_000, 'd1'));
    expect(paid[0]).toBe(paid[1]);
    expect((await app.debts.list(id))[0].paidCents).toBe(15_000);

    await app.cards.save(id, null, { name: 'Visa', closingDay: 20, dueDay: 5, openingCents: 20_000 });
    const [card] = await app.cards.list(id);
    await twice(() => app.cards.pay(id, card.id, 15_000, 'c1'));
    expect((await app.cards.list(id))[0].debtCents).toBe(5_000);
  });

  it('018: si otra operación falla a la vez, el monto del día queda guardado', async () => {
    const { app, id, home, food } = await start(plain);
    app.setDay('2026-12-17');
    const failing = app.movements.add(id, { ...expense(1_000, food.id, '2026-12-17'), fixedOccurrenceId: 999 }).catch((e) => e.code);
    const [{ budget }, code] = await Promise.all([home(), failing]);
    expect(code).toBe('NO_ENCONTRADO');
    expect(await app.db.getFirstAsync('SELECT budget_cents AS c FROM daily_budget_snapshots WHERE local_date = ?', '2026-12-17')).toEqual({ c: budget.budgetCents });
  });
});
