/** "Contar lo que ya tengo ahorrado": la meta del mes es un total, no solo ahorro nuevo. */
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import type { LocalDate } from '@/app/shared/domain/calendar';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

/** Sueldo de S/ 1,230 el día 1, meta de S/ 900, colchón de S/ 40 y S/ 100 ahorrados de antes. */
const draft: SetupDraft = {
  ...draftA,
  fixedIncome: { amountCents: 123_000, frequency: 'MENSUAL', payDays: [1], nextPayDate: '2027-01-01' },
  savings: { mode: 'MONTO', value: 90_000 },
  fixedPayments: [],
  cushionCents: 4_000,
  openingBalanceCents: 10_000,
  alreadySavedCents: 10_000,
  hasLastSalary: false,
};

const start = async (over: Partial<SetupDraft> = {}, day: LocalDate = '2026-12-16') => {
  const app = setupApp();
  app.setDay(day);
  const { id } = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(id, { ...draft, ...over });
  const [food] = await app.categoryCatalog.listCategories(id);
  const earn = (cents: number, date: LocalDate) => app.movements.add(id, { ...expense(cents, 0, date), type: 'INGRESO', categoryId: null, necessity: null, isSalary: true });
  return {
    app,
    id,
    profile,
    earn,
    spend: (cents: number, date: LocalDate) => app.movements.add(id, expense(cents, food.id, date)),
    savings: async () => (await app.budget.home(id, profile)).savings,
    free: async () => (await app.budget.assignable(id, profile)).maxCents,
    count: (on: boolean) => app.budget.countSaved(id, profile, on),
  };
};
/** Ya cobró enero. */
const january = async (over?: Partial<SetupDraft>) => {
  const c = await start(over);
  c.app.setDay('2027-01-01');
  await c.earn(123_000, '2027-01-01');
  return c;
};

/** Cobró el 30 de diciembre y todavía no aparta. */
const december = async () => {
  const c = await start({ fixedIncome: { amountCents: 123_000, frequency: 'MENSUAL', payDays: [30], nextPayDate: '2026-12-30' } }, '2026-12-01'); // un mes completo: cuenta para la racha
  c.app.setDay('2026-12-30');
  await c.earn(123_000, '2026-12-30');
  await c.spend(23_300, '2026-12-30'); // quedan S/ 1,097 en total
  return c;
};

describe('apartar y retirar', () => {
  /** Lo que dice "Tienes" en el desglose del monto del día. */
  const have = async ({ app, id, profile }: Awaited<ReturnType<typeof start>>) => {
    const { budget, savings, balanceCents } = await app.budget.home(id, profile);
    return { have: budget.availableCents + savings.savedBeforeTodayCents, balance: balanceCents, saved: savings.totalSavedCents };
  };

  it.each(['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-05'])('el %s no cambian lo que se tiene', async (day) => {
    const c = await december();
    c.app.setDay(day);
    expect(await have(c)).toEqual({ have: 109_700, balance: 109_700, saved: 10_000 });
    await c.app.savings.setAside(c.id, c.profile, 90_000, 'a1');
    expect(await have(c)).toEqual({ have: 109_700, balance: 109_700, saved: 100_000 });
    await c.app.savings.withdraw(c.id, 100_000, 'r1');
    expect(await have(c)).toEqual({ have: 109_700, balance: 109_700, saved: 0 });
    expect(await c.app.savings.spendable(c.id, c.profile)).toBe(109_700);
  });
});

describe('contar lo ya ahorrado', () => {
  it('libera justo lo que había de antes, en Categorías, en Inicio y en el monto del día', async () => {
    const c = await january();
    await c.spend(23_300, '2027-01-01'); // quedan S/ 1,097 en total
    expect(await c.savings()).toMatchObject({ monthTargetCents: 90_000, pendingNowCents: 90_000 });
    const before = { free: await c.free(), day: (await c.app.budget.todayBudget(c.id, c.profile)).budgetCents };
    expect(before.free).toBe(109_700 - 10_000 - 90_000 - 4_000);

    await c.count(true);
    expect(await c.savings()).toMatchObject({ monthTargetCents: 80_000, pendingNowCents: 80_000, countedCents: 10_000 });
    expect(await c.free()).toBe(before.free + 10_000);
    expect((await c.app.budget.todayBudget(c.id, c.profile)).budgetCents).toBeGreaterThan(before.day);

    // Dos veces es lo mismo que una, y se puede quitar.
    await c.count(true);
    expect(await c.free()).toBe(before.free + 10_000);
    await c.count(false);
    expect(await c.free()).toBe(before.free);
    expect(await c.savings()).toMatchObject({ monthTargetCents: 90_000, countedCents: 0 });
  });

  it('al apartar el resto se cumple el mes, y el siguiente vuelve a pedir la meta entera', async () => {
    const c = await january();
    await c.count(true);
    await c.app.savings.setAside(c.id, c.profile, 80_000);
    expect(await c.savings()).toMatchObject({ pendingNowCents: 0, totalSavedCents: 90_000, grewThisMonthCents: 80_000, monthTargetCents: 80_000 });
    c.app.setDay('2027-02-01');
    await c.earn(123_000, '2027-02-01');
    expect(await c.savings()).toMatchObject({ monthTargetCents: 90_000, pendingNowCents: 90_000, carriedCents: 0, countedCents: 0 });
    c.app.setDay('2027-02-04');
    expect((await c.app.streaks.summary(c.id, c.profile)).monthly).toMatchObject({ lastMonth: '2027-01', lastOutcome: 'CUMPLIDO' });
  });

  it('marcado antes de cobrar, cuenta cuando llega el sueldo', async () => {
    const c = await start();
    c.app.setDay('2027-01-01');
    await c.count(true);
    await c.earn(123_000, '2027-01-01');
    expect((await c.savings()).pendingNowCents).toBe(80_000);
  });

  it('si el sueldo de ese mes llega el 2 del siguiente, tampoco se pide de más', async () => {
    const c = await start({ fixedIncome: { amountCents: 123_000, frequency: 'MENSUAL', payDays: [30], nextPayDate: '2026-12-30' } });
    c.app.setDay('2026-12-30');
    await c.count(true);
    c.app.setDay('2027-01-02');
    await c.earn(123_000, '2027-01-02');
    expect((await c.savings()).pendingNowCents).toBe(80_000);
  });

  it('con más ahorrado que la meta, este mes no se pide nada y la racha no se rompe', async () => {
    const c = await january({ openingBalanceCents: 100_000, alreadySavedCents: 100_000 });
    await c.count(true);
    expect(await c.savings()).toMatchObject({ monthTargetCents: 0, pendingNowCents: 0 });
    c.app.setDay('2027-02-04');
    expect((await c.app.streaks.summary(c.id, c.profile)).monthly.lastOutcome).not.toBe('NO_CUMPLIDO');
  });

  it('los primeros días del mes baja lo que falta del anterior, y ese mes se cumple', async () => {
    const c = await december();
    c.app.setDay('2027-01-01');
    expect(await c.savings()).toMatchObject({ pendingNowCents: 90_000, carriedCents: 90_000 });
    const free = await c.free();
    await c.count(true);
    await c.count(true);
    expect(await c.savings()).toMatchObject({ pendingNowCents: 80_000, monthTargetCents: 90_000 });
    expect(await c.free()).toBeGreaterThan(free);

    // Quitarlo lo deja como estaba.
    await c.count(false);
    expect(await c.savings()).toMatchObject({ pendingNowCents: 90_000 });
    expect(await c.free()).toBe(free);
    expect((await c.app.streaks.summary(c.id, c.profile)).completing).toMatchObject({ missingCents: 90_000 });

    await c.count(true);
    expect((await c.app.streaks.summary(c.id, c.profile)).completing).toMatchObject({ missingCents: 80_000 });
    await c.app.savings.setAside(c.id, c.profile, 80_000);
    expect(await c.savings()).toMatchObject({ pendingNowCents: 0, totalSavedCents: 90_000, monthTargetCents: 90_000 });
    c.app.setDay('2027-01-04');
    expect((await c.app.streaks.summary(c.id, c.profile)).monthly).toMatchObject({ lastMonth: '2026-12', lastOutcome: 'CUMPLIDO' });
    // Lo contado ya se usó en diciembre: enero pide su meta entera.
    c.app.setDay('2027-01-30');
    await c.earn(123_000, '2027-01-30');
    expect((await c.savings()).pendingNowCents).toBe(90_000);
  });

  it('"Ya no reservar eso" no deja lo contado bajando la meta de este mes', async () => {
    const c = await december();
    c.app.setDay('2027-01-01');
    await c.count(true);
    await c.app.budget.skipCarried(c.id, c.profile);
    expect(await c.savings()).toMatchObject({ pendingNowCents: 0, monthTargetCents: 90_000 });
  });

  it('lo que ya se retiró no se puede contar', async () => {
    const c = await december();
    c.app.setDay('2027-01-01');
    await c.app.savings.withdraw(c.id, 10_000, 'r1');
    expect(await c.app.budget.countable(c.id, c.profile)).toBe(0);
  });

  it('va en el respaldo', async () => {
    const c = await january();
    await c.count(true);
    const free = await c.free();
    await c.app.backup.shareBackup(c.id);
    await c.count(false);
    await c.app.backup.restore(c.id, c.app.shared[c.app.shared.length - 1].content);
    expect(await c.free()).toBe(free);
  });
});
