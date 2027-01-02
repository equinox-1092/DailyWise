/** Casos de la auditoría de la versión 1.18.14 (AUD-032 a AUD-042). Cada uno se reprodujo antes de corregirlo. */
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import { proposeAdjustments } from '@/app/features/budget/domain/daily-budget';
import { previewSetup } from '@/app/features/onboarding/domain/setup-preview';
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import { addDays, type LocalDate } from '@/app/shared/domain/calendar';
import appConfig from '../../../../app.json';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const saver: SetupDraft = { ...draftA, fixedPayments: [], cushionCents: 0, savings: { mode: 'PORCENTAJE', value: 1_000 }, openingBalanceCents: 0, hasLastSalary: false };
const paidOn = (day: number, nextPayDate: LocalDate): SetupDraft => ({ ...saver, fixedIncome: { amountCents: 300_000, frequency: 'MENSUAL', payDays: [day], nextPayDate } });
const variable = (availableCents: number): SetupDraft => ({
  incomeType: 'VARIABLE',
  expenseStyle: 'FLUCTUANTES',
  variableIncome: { availableCents, nextEstimatedDate: null, referenceMonthlyCents: null, savingsPercent: 0 },
  fixedPayments: [],
  cushionCents: 0,
});
const start = async (draft: SetupDraft, day: LocalDate) => {
  const app = setupApp();
  app.setDay(day);
  const { id } = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(id, draft);
  const [food] = await app.categoryCatalog.listCategories(id);
  const home = () => app.budget.home(id, profile);
  return {
    app,
    id,
    profile,
    home,
    streak: () => app.streaks.summary(id, profile),
    spend: (cents: number, date: LocalDate) => app.movements.add(id, expense(cents, food.id, date)),
    earn: (cents: number, date: LocalDate, isSalary: boolean | null = true) =>
      app.movements.add(id, { ...expense(cents, 0, date), type: 'INGRESO', categoryId: null, necessity: null, isSalary }),
    /** Pulsa Apartar en Inicio si lo pide. */
    accept: async (key: string) => {
      const { pendingNowCents } = (await home()).savings;
      if (pendingNowCents > 0) await app.savings.setAside(id, profile, pendingNowCents, key);
    },
  };
};
type Case = Awaited<ReturnType<typeof start>>;

/** Cobra en `pays` y acepta lo que pide Inicio `wait` días después. Devuelve lo guardado y los meses de racha. */
const payAndSave = async ({ app, earn, accept, home, streak }: Case, pays: LocalDate[], cents: number, end: LocalDate, wait = 0) => {
  for (const day of pays) {
    app.setDay(day);
    await earn(cents, day);
    app.setDay(addDays(day, wait));
    await streak();
    await accept(day);
  }
  app.setDay(end);
  return { saved: (await home()).savings.totalSavedCents, months: (await streak()).monthly.current };
};

describe('032: el ahorro de cada sueldo, llegue cuando llegue', () => {
  const firsts = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}-01`);
  const early: Record<string, LocalDate> = { '2027-01-01': '2026-12-31', '2027-05-01': '2027-04-30', '2027-08-01': '2027-07-30', '2027-11-01': '2027-10-29' };

  it('todo 2027 cobrando el 1, con los adelantos por feriado y fin de semana', async () => {
    const c = await start(paidOn(1, '2027-01-01'), '2026-12-01');
    expect(await payAndSave(c, ['2026-12-01', ...firsts.map((d) => early[d] ?? d)], 300_000, '2028-01-04')).toEqual({ saved: 390_000, months: 13 });
  });

  it('el de diciembre llega el 2 de enero', async () => {
    const c = await start(paidOn(30, '2026-12-30'), '2026-12-16');
    expect((await payAndSave(c, ['2027-01-02', '2027-01-30', '2027-02-28'], 300_000, '2027-03-04')).saved).toBe(90_000);
  });

  it('semanal: el del viernes 1 de enero llega el jueves', async () => {
    const c = await start({ ...saver, fixedIncome: { amountCents: 70_000, frequency: 'SEMANAL', payDays: [], nextPayDate: '2026-12-04' } }, '2026-12-01');
    const pays = Array.from({ length: 17 }, (_, i) => addDays('2026-12-04', i * 7)).map((d) => (d === '2027-01-01' ? '2026-12-31' : d));
    expect(await payAndSave(c, pays, 70_000, '2027-04-04')).toEqual({ saved: 119_000, months: 4 });
  });

  it.each([
    ['el día 2, y aparta ese día', 2, 0],
    ['el día 2, y aparta días después', 2, 4],
    ['el día 5', 5, 0],
  ])('a quien siempre le pagan tarde, %s, no se le rompe la racha', async (_name, day, wait) => {
    const c = await start(paidOn(30, '2026-12-30'), '2026-12-16');
    const pays = [1, 2, 3, 4, 5, 6].map((m) => `2027-0${m}-0${day}`);
    const { saved, months } = await payAndSave(c, pays, 300_000, '2027-07-01', wait);
    expect(saved).toBe(180_000);
    expect(months).toBeGreaterThanOrEqual(5);
  });

  it('un ingreso que no es sueldo no pide el ahorro de otro sueldo', async () => {
    const { app, home, earn } = await start(saver, '2026-12-16');
    app.setDay('2026-12-30');
    await earn(300_000, '2026-12-30');
    await earn(200_000, '2026-12-30', false);
    expect((await home()).savings.pendingNowCents).toBe(30_000);
  });

  it('al abrir la cuenta con el sueldo del mes que viene, su ahorro es de ese mes', async () => {
    const { app, home, accept, streak } = await start({ ...paidOn(1, '2027-01-01'), openingBalanceCents: 300_000, hasLastSalary: true, salaryIsNext: true }, '2026-12-30');
    expect((await home()).budget.pendingSavingsCents).toBe(30_000);
    await accept('k');
    app.setDay('2027-01-10');
    expect((await home()).savings).toMatchObject({ pendingNowCents: 0, setAsideThisMonthCents: 30_000 });
    app.setDay('2027-02-03');
    expect((await streak()).monthly).toMatchObject({ current: 1, lastMonth: '2027-01' });
  });
});

describe('una sola cifra de ahorro por apartar', () => {
  const rent = { name: 'Alquiler', amountCents: 100_000, dueDay: 15, categoryName: 'Otros', paidThisPeriod: true };

  it('033: el botón no pide lo que ya es de un pago, y aceptarlo no crea un faltante', async () => {
    const { app, home, earn, spend, accept } = await start({ ...saver, fixedPayments: [rent] }, '2026-12-16');
    app.setDay('2026-12-30');
    await earn(300_000, '2026-12-30');
    await spend(195_000, '2026-12-30');
    app.setDay('2027-01-02');
    const { budget, savings } = await home();
    expect([budget.pendingSavingsCents, savings.pendingNowCents]).toEqual([5_000, 5_000]);
    await accept('k');
    app.setDay('2027-01-03');
    expect((await home()).budget.shortfallCents).toBe(0);
  });

  it('033: al configurar, si todo lo que hay es para el ahorro se propone ahorrar menos', () => {
    const { budget, savingsGapCents } = previewSetup({ ...saver, openingBalanceCents: 100_000, cushionCents: 95_000, hasLastSalary: true }, '2026-12-16');
    expect(budget).toMatchObject({ budgetCents: 0, shortfallCents: 0, pendingSavingsCents: 5_000 });
    expect(proposeAdjustments(budget, savingsGapCents)).toEqual([{ kind: 'POSPONER_AHORRO', byCents: 5_000 }]);
  });

  it('034: corregir el ahorro gastado quita el aviso ese día y el siguiente, y no se vuelve a pedir', async () => {
    const { app, id, profile, home, earn, spend, accept } = await start(saver, '2026-12-01');
    await earn(300_000, '2026-12-01');
    await accept('a');
    app.setDay('2026-12-02');
    await spend(290_000, '2026-12-02');
    app.setDay('2026-12-03');
    expect((await home()).shortfallCents).toBe(20_000);
    const { undo } = await app.savings.releaseSpent(id, profile, 'r');
    expect(await home()).toMatchObject({ shortfallCents: 0, savings: { totalSavedCents: 10_000, pendingNowCents: 0 } });
    // Ni cuando vuelve a haber dinero.
    await earn(50_000, '2026-12-03', false);
    app.setDay('2026-12-04');
    expect(await home()).toMatchObject({ shortfallCents: 0, budget: { shortfallCents: 0 }, savings: { pendingNowCents: 0 } });
    await undo();
    expect((await home()).savings.totalSavedCents).toBe(30_000);
  });

  it('038: Categorías resta el mismo ahorro que Inicio', async () => {
    const { app, id, profile, home, earn, spend } = await start(saver, '2026-12-01');
    await earn(300_000, '2026-12-01');
    app.setDay('2026-12-29');
    await spend(290_000, '2026-12-29');
    app.setDay('2027-01-02');
    const { parts, availableCents, maxCents } = await app.budget.assignable(id, profile);
    expect(parts.pendingSavingsCents).toBe((await home()).savings.pendingNowCents);
    expect([availableCents, maxCents]).toEqual([0, 0]);
  });
});

describe('a qué mes pertenece lo que se aparta', () => {
  const december = async () => {
    const c = await start(saver, '2026-12-01');
    await c.earn(300_000, '2026-12-01');
    return c;
  };

  it('035: el día 1, un solo toque en Inicio cumple diciembre; el segundo no guarda nada, y se puede deshacer', async () => {
    const { app, id, profile, home, streak } = await december();
    app.setDay('2027-01-01');
    expect((await streak()).completing).toEqual({ month: '2026-12', missingCents: 30_000 });
    await Promise.all([app.savings.setAside(id, profile, 30_000, 'k'), app.savings.setAside(id, profile, 30_000, 'k')]);
    expect((await home()).savings).toMatchObject({ totalSavedCents: 30_000, pendingNowCents: 0, setAsideThisMonthCents: 0 });
    expect(await streak()).toMatchObject({ completing: null, monthly: { current: 1, lastMonth: '2026-12' } });
    await app.savings.undo(id, profile, 'k');
    expect((await home()).savings).toMatchObject({ totalSavedCents: 0, pendingNowCents: 30_000 });
    // Lo que pasa de lo atrasado es de enero.
    await app.savings.setAside(id, profile, 40_000, 'm');
    expect((await home()).savings).toMatchObject({ totalSavedCents: 40_000, setAsideThisMonthCents: 10_000 });
    await app.savings.undo(id, profile, 'm');
    expect((await home()).savings.totalSavedCents).toBe(0);
  });

  it('035: también si este mes ya tenía anotado con cuánto empezó', async () => {
    const { app, id, profile, streak } = await december();
    app.setDay('2027-01-01');
    const next = await app.onboarding.changeProfile(id, profile, { ...profileToDraft(profile, '2027-01-01'), cushionCents: 100 });
    await app.savings.setAside(id, next, 30_000, 'k');
    expect((await app.budget.home(id, next)).savings.pendingNowCents).toBe(0);
    expect((await streak()).completing).toBeNull();
    await app.savings.undo(id, next, 'k');
    expect((await app.budget.home(id, next)).savings.pendingNowCents).toBe(30_000);
  });

  it('039: el ahorro atrasado no cumple el mes nuevo', async () => {
    const { app, home, earn, accept, streak } = await december();
    app.setDay('2027-01-05');
    await accept('k');
    app.setDay('2027-01-30');
    await earn(300_000, '2027-01-30');
    expect((await home()).savings).toMatchObject({ setAsideThisMonthCents: 0, monthTargetCents: 30_000, pendingNowCents: 30_000 });
    app.setDay('2027-02-01');
    expect((await streak()).completing).toEqual({ month: '2027-01', missingCents: 30_000 });
    await accept('m');
    app.setDay('2027-02-03');
    expect((await streak()).monthly).toMatchObject({ lastMonth: '2027-01', lastOutcome: 'CUMPLIDO' });
  });

  it('037: retirar para gastar sube el monto de mañana; si no, sigue reservado. Se puede deshacer', async () => {
    const { app, id, profile, home, accept } = await december();
    await accept('a');
    app.setDay('2026-12-10');
    const before = (await home()).tomorrowBudgetCents;
    await app.savings.withdraw(id, 30_000, 'b');
    expect(await home()).toMatchObject({ tomorrowBudgetCents: before, savings: { pendingNowCents: 30_000 } });
    await app.savings.undo(id, profile, 'b');
    const { undo } = await app.savings.withdraw(id, 30_000, 'c', profile);
    const after = await home();
    expect(after.savings.pendingNowCents).toBe(0);
    expect(after.tomorrowBudgetCents - before).toBeGreaterThan(1_500);
    await undo();
    expect(await home()).toMatchObject({ tomorrowBudgetCents: before, savings: { totalSavedCents: 30_000, pendingNowCents: 0 } });
  });

  it('041: una anotación de un mes que aún no llega no hace aparecer ahorro antiguo, y lo de ahora sí se arrastra', async () => {
    const { app, id, home, earn } = await december();
    await app.db.runAsync("INSERT INTO savings_carry (user_id, month, amount_cents) VALUES (?, '2027-08', 0)", id);
    app.setDay('2027-01-30');
    expect((await home()).savings.pendingNowCents).toBe(0);
    await earn(300_000, '2027-01-30');
    app.setDay('2027-03-05');
    expect((await home()).savings.carriedCents).toBe(30_000);
  });
});

describe('sobrante y racha', () => {
  it('036: una compra que cabe en lo que sobra no baja ningún día ni corta la racha', async () => {
    const { app, id, profile, home, earn, spend, streak } = await start({ ...saver, savings: { mode: 'PORCENTAJE', value: 0 } }, '2026-12-16');
    app.setDay('2026-12-30');
    await earn(300_000, '2026-12-30');
    for (let day = '2026-12-30'; day < '2027-01-28'; day = addDays(day, 1)) {
      app.setDay(day);
      await spend(Math.floor((await home()).budget.budgetCents / 2), day);
    }
    app.setDay('2027-01-28');
    const { surplusCents, budget } = await home();
    const ask = await app.budget.canIAfford(id, profile, 40_000);
    expect(ask).toMatchObject({ light: 'VERDE', reason: 'DEL_SOBRANTE', tomorrowAfterCents: ask.tomorrowBeforeCents });
    await spend(40_000, '2027-01-28');
    expect(await home()).toMatchObject({ remainingCents: 0, fromSurplusCents: 40_000 - budget.budgetCents, status: { light: 'AMARILLO' } });
    // Más que el sobrante sí es pasarse, y solo por la diferencia.
    const extra = await spend(surplusCents, '2027-01-28');
    expect(await home()).toMatchObject({ remainingCents: budget.budgetCents - 40_000, status: { light: 'ROJO' } });
    app.setDay('2027-01-29');
    expect((await streak()).thisMonth.at(-1)?.outcome).toBe('EXCEDIDO');
    await app.movements.remove(id, extra.id);
    expect((await streak()).thisMonth.at(-1)?.outcome).toBe('CUMPLIDO');
  });

  it('040: borrar el ingreso que subió el día lo vuelve a juzgar con su monto', async () => {
    const { app, id, home, earn, spend, streak } = await start(variable(30_000), '2026-12-10');
    await home();
    await spend(5_000, '2026-12-10');
    const fake = await earn(500_000, '2026-12-10', null);
    await home();
    app.setDay('2026-12-11');
    expect((await streak()).thisMonth.at(-1)?.outcome).toBe('CUMPLIDO');
    await app.movements.remove(id, fake.id);
    expect((await streak()).thisMonth.at(-1)?.outcome).toBe('EXCEDIDO');
  });

  it('040: el mes que terminó se juzga con la meta que tenía, aunque se cambie dos veces', async () => {
    const { app, id, profile, earn } = await start(saver, '2026-12-01');
    await earn(300_000, '2026-12-01');
    app.setDay('2027-01-01');
    let now = profile;
    for (const value of [1, 5_000]) now = await app.onboarding.changeProfile(id, now, { ...profileToDraft(now, '2027-01-01'), savings: { mode: 'PORCENTAJE', value } });
    expect((await app.streaks.summary(id, now)).completing).toEqual({ month: '2026-12', missingCents: 30_000 });
    // Y el respaldo lo recuerda.
    await app.backup.shareBackup(id);
    const restored = await app.backup.restore(id, app.shared[0].content);
    expect((await app.streaks.summary(id, restored)).completing).toEqual({ month: '2026-12', missingCents: 30_000 });
  });
});

it('042: la app no pide mostrarse sobre otras', () => expect(appConfig.expo.android.blockedPermissions).toContain('android.permission.SYSTEM_ALERT_WINDOW'));
