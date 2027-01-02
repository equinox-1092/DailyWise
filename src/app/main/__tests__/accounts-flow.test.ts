/** Cuentas, transferencias, ahorro automático, su calendario, el porcentaje de cada mes y la racha con retiros. */
import type { FinancialProfile, SavingsPlan } from '@/app/features/budget/domain/financial-profile';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import type { LocalDate } from '@/app/shared/domain/calendar';
import { draftA, expense, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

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

const start = async ({ plan = { kind: 'INGRESO' }, d = draft, day = '2027-01-05' }: { plan?: SavingsPlan; d?: SetupDraft; day?: LocalDate } = {}) => {
  const app = setupApp({ plan });
  app.setDay('2026-12-20');
  const { id } = await app.auth.register('ana', 'clave1234');
  let profile: FinancialProfile = await app.onboarding.completeSetup(id, d);
  const [food] = await app.categoryCatalog.listCategories(id);
  app.setDay(day);
  const income = (cents: number, extra = {}) => ({ ...expense(cents, 0, app.budget.today()), type: 'INGRESO' as const, categoryId: null, necessity: null, ...extra });
  const saved = async () => (await app.budget.home(id, profile)).savings;
  return {
    app,
    id,
    food,
    income,
    saved,
    profile: () => profile,
    reload: async () => {
      profile = (await app.budget.loadProfile(id))!;
    },
    goal: async (savings: SetupDraft['savings']) => {
      profile = await app.onboarding.changeProfile(id, profile, { ...profileToDraft(profile, app.budget.today()), savings });
    },
    home: () => app.budget.home(id, profile),
    history: () => app.budget.savingsHistory(id, profile),
    earn: (cents: number, extra = {}, key?: string) => app.movements.add(id, income(cents, extra), key),
    spend: (cents: number, extra = {}) => app.movements.add(id, { ...expense(cents, food.id, app.budget.today()), ...extra }),
    accounts: () => app.accounts.list(id),
    balances: async () => Object.fromEntries((await app.accounts.list(id)).map((a) => [a.name, a.balanceCents])),
    /** Las cuentas siempre suman el saldo. */
    squares: async () => {
      await app.budget.home(id, (profile = (await app.budget.loadProfile(id))!));
      const sum = (await app.accounts.list(id)).reduce((total, a) => total + a.balanceCents, 0);
      expect(sum).toBe((await app.budget.home(id, profile)).balanceCents);
    },
  };
};

describe('ahorro automático', () => {
  it('aparta el 20 % al registrar el ingreso, una sola vez', async () => {
    const c = await start();
    await Promise.all([c.earn(123_000, {}, 'k'), c.earn(123_000, {}, 'k')]);
    expect(await c.saved()).toMatchObject({ totalSavedCents: 109_600, pendingNowCents: 0 });
    await c.app.savings.autoSave(c.id);
    await c.earn(50_000, { isSalary: false });
    expect((await c.saved()).totalSavedCents).toBe(119_600);
    expect((await c.history()).at(-1)!.operations.map((o) => [o.auto, o.kind, o.amountCents])).toEqual([[true, 'META', 10_000], [true, 'META', 24_600]]);
  });

  it('borrar, corregir o recuperar el ingreso mueve lo que se apartó de él', async () => {
    const c = await start();
    const m = await c.earn(123_000);
    await c.app.movements.update(c.id, m.id, c.income(100_000));
    expect((await c.saved()).totalSavedCents).toBe(105_000);
    await c.app.movements.update(c.id, m.id, c.income(100_000, { description: 'Sueldo' }));
    expect((await c.history()).at(-1)!.operations).toHaveLength(1);
    const gone = await c.app.movements.remove(c.id, m.id);
    expect(await c.saved()).toMatchObject({ totalSavedCents: 85_000, pendingNowCents: 0 });
    await c.app.movements.undoRemove(c.id, gone);
    expect((await c.saved()).totalSavedCents).toBe(105_000);
  });

  it('si ese ahorro ya se retiró, borrar el ingreso no deja el ahorro en negativo', async () => {
    const c = await start({ d: { ...draft, alreadySavedCents: 0 } });
    const m = await c.earn(123_000);
    await c.app.savings.withdraw(c.id, 24_600, 'r', c.profile());
    await c.app.savings.autoSave(c.id);
    expect((await c.saved()).totalSavedCents).toBe(0); // lo retirado para gastar no se vuelve a apartar
    await c.app.movements.remove(c.id, m.id);
    expect((await c.saved()).totalSavedCents).toBe(0);
  });

  it('no deja sin dinero a un pago reservado: aparta lo que cabe y el resto sigue pendiente', async () => {
    const rent = { name: 'Alquiler', amountCents: 110_000, dueDay: 20, categoryName: 'Servicios', paidThisPeriod: true };
    const c = await start({ d: { ...draft, openingBalanceCents: 0, alreadySavedCents: 0, fixedPayments: [rent] } });
    await c.earn(123_000);
    expect(await c.saved()).toMatchObject({ totalSavedCents: 13_000, pendingNowCents: 0 });
    expect((await c.home()).shortfallCents).toBe(0);
  });

  it('la app lo completa al abrirse si quedó a medias, y con plan manual no aparta nada', async () => {
    const c = await start({ plan: { kind: 'MANUAL' } });
    await c.earn(123_000);
    await c.app.savings.autoSave(c.id);
    expect(await c.saved()).toMatchObject({ totalSavedCents: 85_000, pendingNowCents: 24_600 });
    await c.app.budget.setSavingsPlan(c.id, c.profile(), { kind: 'INGRESO' });
    expect(await c.app.savings.autoSave(c.id)).toBe(24_600);
    expect(await c.app.savings.autoSave(c.id)).toBe(0);
  });
});

describe('fecha propia del ahorro', () => {
  const plan: SavingsPlan = { kind: 'FECHA', schedule: { frequency: 'MENSUAL', payDays: [15], anchorDate: '2027-01-15' } };

  it('espera a su día, aparta una vez y deja lo que llegue después para el siguiente', async () => {
    const c = await start({ plan });
    await c.earn(123_000);
    expect(await c.saved()).toMatchObject({ totalSavedCents: 85_000, pendingNowCents: 24_600 });
    c.app.setDay('2027-01-17'); // la app no se abrió el 15
    expect(await c.app.savings.autoSave(c.id)).toBe(24_600);
    await c.earn(50_000, { isSalary: false });
    expect(await c.app.savings.autoSave(c.id)).toBe(0);
    expect(await c.saved()).toMatchObject({ totalSavedCents: 109_600, pendingNowCents: 10_000 });
    c.app.setDay('2027-02-15');
    expect(await c.app.savings.autoSave(c.id)).toBe(10_000);
    expect(await c.app.savings.autoSave(c.id)).toBe(0);
  });

  it('por semana y por quincena, y rechaza días que no existen', async () => {
    const c = await start({ plan: { kind: 'FECHA', schedule: { frequency: 'SEMANAL', payDays: [], anchorDate: '2027-01-08' } } });
    await c.earn(123_000);
    c.app.setDay('2027-01-08');
    expect(await c.app.savings.autoSave(c.id)).toBe(24_600);
    for (const schedule of [{ frequency: 'QUINCENAL', payDays: [5, 5] }, { frequency: 'MENSUAL', payDays: [40] }, { frequency: 'MENSUAL', payDays: [] }] as const) {
      await expect(c.app.budget.setSavingsPlan(c.id, c.profile(), { kind: 'FECHA', schedule: { ...schedule, payDays: [...schedule.payDays], anchorDate: '2027-01-08' } })).rejects.toMatchObject({ code: 'DIA_INVALIDO' });
    }
  });

  it('cambiar la meta del mes conserva el calendario', async () => {
    const c = await start();
    await c.app.budget.setSavingsPlan(c.id, c.profile(), plan);
    await c.reload();
    await c.goal({ mode: 'PORCENTAJE', value: 1_000 });
    expect(c.profile().savingsPlan).toEqual(plan);
  });
});

it('el historial guarda el porcentaje de cada mes, también varios meses después', async () => {
  const c = await start();
  await c.earn(123_000);
  c.app.setDay('2027-02-05');
  await c.goal({ mode: 'PORCENTAJE', value: 3_000 });
  await c.earn(123_000);
  c.app.setDay('2027-04-05');
  await c.goal({ mode: 'MONTO', value: 10_000 });
  await c.goal({ mode: 'MONTO', value: 12_000 });
  const rows = (await c.history()).map((p) => [p.month, p.appliedBp, p.targetCents]);
  expect(rows).toEqual([['2026-12', 2_000, 24_600], ['2027-01', 2_000, 24_600], ['2027-02', 3_000, 36_900], ['2027-03', 3_000, 36_900], ['2027-04', null, 12_000]]);
});

describe('racha con retiros', () => {
  const judged = async (c: Awaited<ReturnType<typeof start>>) => {
    c.app.setDay('2027-02-10');
    return (await c.app.streaks.monthDays(c.id, c.profile(), '2027-01')).find((d) => d.date === '2027-01-05')!.outcome;
  };

  it('retirar después de pasarse no salva el día', async () => {
    const c = await start();
    const { remainingCents, surplusCents } = await c.home();
    await c.spend(remainingCents + surplusCents + 1_000);
    await c.app.savings.withdraw(c.id, 85_000, 'r', c.profile());
    expect((await c.home()).remainingCents).toBeGreaterThanOrEqual(0);
    expect(await judged(c)).toBe('EXCEDIDO');
  });

  it('retirar antes de gastar sí cuenta', async () => {
    const c = await start();
    await c.home();
    await c.app.savings.withdraw(c.id, 85_000, 'r', c.profile());
    await c.spend((await c.home()).remainingCents);
    expect(await judged(c)).toBe('CUMPLIDO');
  });
});

describe('cuentas', () => {
  const withYape = async () => {
    const c = await start();
    await c.app.accounts.create(c.id, { name: 'Yape', kind: 'BILLETERA', cents: 20_000, counted: true });
    await c.squares();
    return { ...c, yape: (await c.accounts())[1].id! };
  };

  it('repartir el saldo no lo cambia, ni el presupuesto', async () => {
    const c = await start();
    const before = await c.home();
    await c.app.accounts.create(c.id, { name: 'Yape', kind: 'BILLETERA', cents: 20_000, counted: true });
    expect(await c.balances()).toEqual({ Principal: 180_000, Yape: 20_000 });
    expect(await c.home()).toEqual(before);
  });

  it('dinero que la app no conocía sube el saldo, sin ser un ingreso ni generar ahorro', async () => {
    const c = await start();
    await c.app.accounts.create(c.id, { name: 'BCP', kind: 'BANCO', cents: 50_000, counted: false });
    await c.reload();
    expect(await c.balances()).toEqual({ Principal: 200_000, BCP: 50_000 });
    expect(await c.home()).toMatchObject({ balanceCents: 250_000, savings: { totalSavedCents: 85_000, incomeThisMonthCents: 0, pendingNowCents: 0 } });
  });

  it('cada operación mueve su cuenta y todo sigue cuadrando', async () => {
    const c = await withYape();
    const spent = await c.spend(5_000, { accountId: c.yape });
    await c.earn(123_000, { accountId: c.yape });
    expect(await c.balances()).toEqual({ Principal: 180_000, Yape: 138_000 });
    expect((await c.history()).at(-1)!.operations[0]).toMatchObject({ auto: true, accountId: c.yape });
    await c.app.movements.update(c.id, spent.id, { ...expense(5_000, c.food.id, '2027-01-05'), accountId: null });
    expect(await c.balances()).toEqual({ Principal: 175_000, Yape: 143_000 });
    await c.app.movements.remove(c.id, spent.id);
    await c.app.cards.save(c.id, null, { name: 'Visa', closingDay: 20, dueDay: 5, openingCents: 10_000 });
    const [visa] = await c.app.cards.list(c.id);
    await c.app.movements.add(c.id, { ...expense(3_000, c.food.id, '2027-01-05'), paymentMethod: 'CREDITO', cardId: visa.id, accountId: c.yape });
    expect((await c.balances()).Yape).toBe(143_000); // la compra con tarjeta no sale de la cuenta
    await c.app.cards.pay(c.id, visa.id, 10_000, 'p', c.yape);
    await c.app.debts.save(c.id, null, { direction: 'ME_DEBEN', person: 'Luis', amountCents: 8_000, dueDate: null, movesCash: true, accountId: c.yape }, 'd');
    const [debt] = await c.app.debts.list(c.id);
    await c.app.debts.pay(c.id, debt.id, 3_000, 'dp', c.yape);
    expect((await c.balances()).Yape).toBe(143_000 - 10_000 - 8_000 + 3_000);
    await c.squares();
  });

  it('transferir mueve el dinero una vez, no es ingreso ni gasto y se puede deshacer', async () => {
    const c = await withYape();
    const before = await c.home();
    await Promise.all([c.app.accounts.transfer(c.id, null, c.yape, 30_000, 't'), c.app.accounts.transfer(c.id, null, c.yape, 30_000, 't')]);
    expect(await c.balances()).toEqual({ Principal: 150_000, Yape: 50_000 });
    expect(await c.home()).toEqual(before);
    const [last] = await c.app.accounts.transfers(c.id);
    await c.app.accounts.removeTransfer(c.id, last.id);
    expect(await c.balances()).toEqual({ Principal: 180_000, Yape: 20_000 });
  });

  it('rechaza lo que no alcanza, la misma cuenta, nombres repetidos y cuentas ajenas', async () => {
    const c = await withYape();
    await expect(c.app.accounts.transfer(c.id, c.yape, null, 20_001, 'a')).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
    await expect(c.app.accounts.transfer(c.id, c.yape, c.yape, 100, 'b')).rejects.toMatchObject({ code: 'OPCION_INVALIDA' });
    await expect(c.app.accounts.create(c.id, { name: ' yape ', kind: 'BANCO', cents: 0, counted: true })).rejects.toMatchObject({ code: 'NOMBRE_DUPLICADO' });
    await expect(c.app.accounts.create(c.id, { name: 'BCP', kind: 'BANCO', cents: 999_999, counted: true })).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
    expect(await c.accounts()).toHaveLength(2); // no quedó una cuenta vacía
    const other = await c.app.auth.register('beto', 'clave1234');
    await expect(c.app.accounts.transfer(other.id, null, c.yape, 100, 'c')).rejects.toMatchObject({ code: 'OPCION_INVALIDA' });
    await expect(c.spend(100, { accountId: 999 })).rejects.toMatchObject({ code: 'OPCION_INVALIDA', field: 'cuenta' });
  });

  it('eliminar una cuenta devuelve su dinero a la principal, y se puede deshacer', async () => {
    const c = await withYape();
    await c.spend(5_000, { accountId: c.yape });
    await c.app.accounts.remove(c.id, c.yape);
    expect(await c.balances()).toEqual({ Principal: 195_000 });
    expect((await c.app.accounts.names(c.id)).get(c.yape)).toBe('Yape');
    await c.squares();
    await c.app.accounts.undoRemove(c.id, c.yape);
    expect(await c.balances()).toEqual({ Principal: 180_000, Yape: 15_000 });
  });

  it('la principal cambia de nombre y lo conserva al editar el perfil', async () => {
    const c = await start();
    await c.app.accounts.edit(c.id, null, { name: 'BCP', kind: 'BANCO' });
    await c.reload();
    await c.goal({ mode: 'PORCENTAJE', value: 1_000 });
    expect((await c.accounts())[0]).toMatchObject({ id: null, name: 'BCP' });
  });

  it('el respaldo las lleva completas, y el ahorro sigue ligado a su ingreso', async () => {
    const c = await withYape();
    const m = await c.earn(123_000, { accountId: c.yape });
    await c.app.accounts.transfer(c.id, c.yape, null, 1_000, 't');
    await c.app.budget.setSavingsPlan(c.id, c.profile(), { kind: 'FECHA', schedule: { frequency: 'QUINCENAL', payDays: [1, 15], anchorDate: '2027-01-15' } });
    const before = await c.balances();
    const file = JSON.stringify(await c.app.backup.build(c.id));
    const other = await c.app.auth.register('beto', 'clave1234');
    await c.app.backup.restore(other.id, file);
    expect(Object.fromEntries((await c.app.accounts.list(other.id)).map((a) => [a.name, a.balanceCents]))).toEqual(before);
    const strip = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (/^(id|.*Id|exportedAt)$/.test(k) ? undefined : v)));
    expect(strip(await c.app.backup.build(other.id))).toEqual(strip(JSON.parse(file)));
    const copy = (await c.app.movements.page(other.id, { limit: 10 })).items.find((x) => x.type === 'INGRESO')!;
    expect(copy.id).not.toBe(m.id);
    await c.app.movements.remove(other.id, copy.id);
    const restored = (await c.app.budget.loadProfile(other.id))!;
    expect((await c.app.budget.home(other.id, restored)).savings.totalSavedCents).toBe(85_000);
    expect((await c.saved()).totalSavedCents).toBe(109_600);
  });
});
