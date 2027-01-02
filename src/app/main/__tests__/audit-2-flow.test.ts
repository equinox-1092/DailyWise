/** Casos de la auditoría de la versión 1.17.14 (AUD-019 a AUD-031). Cada uno se reprodujo antes de corregirlo. */
import { DatabaseSync } from 'node:sqlite';
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import { expectedIncome } from '@/app/features/budget/domain/savings';
import { addDays, type LocalDate } from '@/app/shared/domain/calendar';
import { MIGRATIONS } from '@/app/shared/data/sqlite/migrations';
import { draftA, expense, limaNoon, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const plain: SetupDraft = { ...draftA, fixedPayments: [], cushionCents: 0, savings: { mode: 'PORCENTAJE', value: 0 }, openingBalanceCents: 20_000 };
const saver: SetupDraft = { ...plain, openingBalanceCents: 0, savings: { mode: 'PORCENTAJE', value: 1_000 }, hasLastSalary: false };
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
    earn: (cents: number, date: LocalDate, isSalary: boolean | null = null) =>
      app.movements.add(id, { ...expense(cents, 0, date), type: 'INGRESO', categoryId: null, necessity: null, isSalary }),
  };
};

describe('019: el ahorro que no se apartó sigue reservado el mes siguiente', () => {
  const december = async () => {
    const c = await start(saver, '2026-12-01');
    await c.earn(300_000, '2026-12-01');
    const reserve = async (day: LocalDate) => {
      c.app.setDay(day);
      return (await c.home()).budget.pendingSavingsCents;
    };
    return { ...c, reserve };
  };

  it('el 31 y el 1 reservan lo mismo, y se dice de dónde viene', async () => {
    const { home, reserve } = await december();
    expect(await reserve('2026-12-31')).toBe(30_000);
    expect(await reserve('2027-01-01')).toBe(30_000);
    expect((await home()).savings).toMatchObject({ pendingNowCents: 30_000, carriedCents: 30_000 });
  });

  it('se acumula mes a mes y se paga con lo que se aparte', async () => {
    const { app, id, profile, home, earn, reserve } = await december();
    app.setDay('2027-01-30');
    await earn(300_000, '2027-01-30');
    expect(await reserve('2027-02-01')).toBe(60_000);
    await app.savings.setAside(id, profile, 45_000, 'a');
    expect((await home()).savings).toMatchObject({ pendingNowCents: 15_000 });
    expect(await reserve('2027-03-01')).toBe(15_000);
  });

  it('apartar para el mes anterior también lo baja', async () => {
    const { app, id, profile, reserve } = await december();
    app.setDay('2027-01-02');
    await app.savings.setAsideForLastMonth(id, profile, 30_000, 'x');
    expect(await reserve('2027-01-03')).toBe(0);
  });

  it('"Ya no reservar eso" lo quita al momento, y se puede deshacer', async () => {
    const { app, id, profile, home, reserve } = await december();
    app.setDay('2027-01-05');
    const before = (await home()).budget.budgetCents;
    const { undo } = await app.budget.skipCarried(id, profile);
    expect((await home()).savings.carriedCents).toBe(0);
    expect((await home()).budget).toMatchObject({ pendingSavingsCents: 0 });
    expect((await home()).budget.budgetCents).toBeGreaterThan(before);
    await undo();
    expect((await home()).budget.budgetCents).toBe(before);
    await app.budget.skipCarried(id, profile);
    expect(await reserve('2027-01-06')).toBe(0);
  });

  it('si ese dinero ya se gastó, no se anuncia como faltante', async () => {
    const { app, home, spend, reserve } = await december();
    app.setDay('2026-12-31');
    await spend(290_000, '2026-12-31');
    expect(await reserve('2027-01-01')).toBeLessThanOrEqual(10_000);
    expect((await home()).budget.shortfallCents).toBe(0);
  });

  it('subir la meta no agranda lo que faltó antes', async () => {
    const { app, id, profile } = await december();
    app.setDay('2027-01-05');
    const more = await app.onboarding.changeProfile(id, profile, { ...profileToDraft(profile, '2027-01-05'), savings: { mode: 'PORCENTAJE', value: 5_000 } });
    expect((await app.budget.home(id, more)).savings.carriedCents).toBe(30_000);
  });

  it('un respaldo lo conserva; uno anterior a este cambio empieza de cero', async () => {
    const { app, id, profile, home } = await december();
    app.setDay('2027-01-05');
    await app.budget.skipCarried(id, profile);
    await app.backup.shareBackup(id);
    const file = JSON.parse(app.shared[0].content);
    expect(file.savingsCarry).toMatchObject([{ month: '2026-12' }, { month: '2027-01', cents: 0 }]);
    delete file.savingsCarry;
    for (const m of file.movements) delete m.isSalary;
    await app.backup.restore(id, JSON.stringify(file));
    expect((await home()).savings.carriedCents).toBe(0);
  });

  it('al actualizar la app no aparecen de golpe los meses anteriores', () => {
    const db = new DatabaseSync(':memory:');
    MIGRATIONS.slice(0, 10).forEach((m) => db.exec(m));
    db.exec("INSERT INTO users VALUES (1,'ana','h','s',1,'a',1); INSERT INTO user_settings (user_id, profile_json) VALUES (1, '{}')");
    db.exec(MIGRATIONS[10]);
    const month = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 7);
    expect(db.prepare('SELECT month, amount_cents AS cents FROM savings_carry').all()).toEqual([expect.objectContaining({ month, cents: 0 })]);
  });
});

describe('monto del día', () => {
  it('020: quien gasta poco no ve todo su sueldo la víspera del cobro, y se le propone ahorrar lo que sobra', async () => {
    const { app, id, profile, home, spend, earn } = await start(plain);
    app.setDay('2026-12-30');
    await earn(310_000, '2026-12-30');
    let median = 0;
    for (let day = '2026-12-30'; day < '2027-01-29'; day = addDays(day, 1)) {
      app.setDay(day);
      const { budget } = await home();
      if (day === '2027-01-13') median = budget.budgetCents;
      await spend(Math.max(1, Math.floor(budget.budgetCents * 0.3)), day);
    }
    app.setDay('2027-01-29');
    const eve = await home();
    expect(eve.budget.budgetCents).toBeLessThanOrEqual(median * 1.5);
    expect(eve.surplusCents).toBeGreaterThan(100_000);
    // Apartarlo no toca lo de hoy.
    await app.savings.setAside(id, profile, eve.surplusCents, 'sobra');
    expect(await home()).toMatchObject({ remainingCents: eve.remainingCents, surplusCents: 0 });
  });

  it('021: con el sueldo por registrar, los límites no reparten más de lo que hay', async () => {
    const { app, id, profile, home } = await start({ ...plain, openingBalanceCents: 300_000 }, '2026-12-30');
    const money = async () => app.budget.assignable(id, profile);
    // La víspera, el sueldo que viene todavía no se reparte.
    app.setDay('2027-01-29');
    expect(await money()).toMatchObject({ maxCents: 300_000, availableCents: 300_000, salaryDue: false });
    for (const day of ['2027-01-30', '2027-01-31', '2027-02-10']) {
      app.setDay(day);
      await home();
      expect(await money()).toMatchObject({ maxCents: 300_000, salaryDue: true });
    }
  });

  it('022: con ingreso variable, un cobro cuenta hoy, sea grande o chico', async () => {
    const draft: SetupDraft = { incomeType: 'VARIABLE', expenseStyle: 'FLUCTUANTES', fixedPayments: [], cushionCents: 0, variableIncome: { availableCents: 30_000, nextEstimatedDate: null, referenceMonthlyCents: 200_000, savingsPercent: 0 } };
    const { home, earn } = await start(draft);
    expect(await home()).toMatchObject({ budget: { budgetCents: 1_000 }, salaryFromCents: null });
    await earn(3_000, '2026-12-16');
    expect((await home()).budget.budgetCents).toBe(1_100);
    await earn(200_000, '2026-12-16');
    expect((await home()).budget.budgetCents).toBe(Math.floor(233_000 / 30));
  });

  it('023: un ingreso marcado como "no es mi sueldo" no adelanta el cobro; uno marcado cuenta aunque sea menor', async () => {
    const { app, home, earn } = await start(plain);
    app.setDay('2026-12-28');
    await earn(160_000, '2026-12-28', false);
    expect((await home()).budget.windowEnd).toBe('2026-12-29');
    app.setDay('2026-12-30');
    expect((await home()).salaryDue).not.toBeNull();
    await earn(100_000, '2026-12-30', true);
    expect(await home()).toMatchObject({ salaryDue: null, budget: { salaryCents: 100_000 } });
  });

  it('023: al abrir la cuenta días antes del cobro, decide lo que responde el usuario', async () => {
    const soon = { ...plain, openingBalanceCents: 300_000, hasLastSalary: true };
    const end = async (salaryIsNext: boolean) => (await (await start({ ...soon, salaryIsNext }, '2026-12-28')).home()).budget.windowEnd;
    expect(await end(true)).toBe('2027-01-29');
    expect(await end(false)).toBe('2026-12-29');
  });
});

describe('ahorro, tarjetas y registros', () => {
  it('024: una meta cuyo dinero ya se gastó muestra lo que hay, y se puede corregir y deshacer', async () => {
    const { app, id, profile, home, spend } = await start({ ...plain, openingBalanceCents: 100_000 });
    await app.goals.save(id, null, { name: 'Viaje', targetCents: 50_000 });
    const goal = async () => (await app.goals.list(id, profile))[0];
    await app.goals.contribute(id, profile, (await goal()).id, 50_000, 'g');
    await spend(90_000, '2026-12-16');
    expect(await goal()).toMatchObject({ savedCents: 50_000, coveredCents: 10_000, progress: 0.2 });
    expect((await home()).savings.uncoveredCents).toBe(40_000);
    const { cents, undo } = await app.savings.releaseSpent(id, profile, 'r');
    expect(cents).toBe(40_000);
    expect(await goal()).toMatchObject({ savedCents: 10_000, coveredCents: 10_000 });
    expect((await home()).savings.uncoveredCents).toBe(0);
    await undo();
    expect((await goal()).savedCents).toBe(50_000);
  });

  it('025: eliminar una compra ya pagada deja el dinero a favor y cubre la siguiente', async () => {
    const { app, id, food } = await start({ ...plain, openingBalanceCents: 100_000 });
    await app.cards.save(id, null, { name: 'Visa', closingDay: 20, dueDay: 5, openingCents: 0 });
    const card = async () => (await app.cards.list(id))[0];
    const { id: cardId } = await card();
    const bought = await app.movements.add(id, { ...expense(30_000, food.id), paymentMethod: 'CREDITO', cardId });
    await app.cards.pay(id, cardId, 30_000, 'p');
    await app.movements.remove(id, bought.id);
    expect(await card()).toMatchObject({ debtCents: 0, creditCents: 30_000 });
    await app.movements.add(id, { ...expense(10_000, food.id), paymentMethod: 'CREDITO', cardId });
    expect(await card()).toMatchObject({ debtCents: 0, creditCents: 20_000 });
  });

  it('026: un pago detectado y confirmado días después se anota con la hora en que llegó', async () => {
    const { app, id, food } = await start(plain);
    await app.detections.enable(id);
    const postedAt = limaNoon('2026-12-16') + 60_000;
    app.advance(3_600_000);
    await app.detections.process({ packageName: 'com.bcp.innovacxion.yapeapp', title: 'Aviso', text: 'Yapeaste S/ 15.00 a Bodega Rosa.', postedAt });
    app.setDay('2026-12-19');
    const [{ pending, draft }] = await app.detections.list(id);
    const { movement } = await app.detections.confirm(id, pending.id, { ...draft, categoryId: food.id, necessity: 'OPCIONAL' });
    expect(movement).toMatchObject({ date: '2026-12-16', createdAt: postedAt });
  });

  it('027: el sueldo de un mes semanal es uno solo en todas las pantallas', async () => {
    const { profile, home } = await start({ ...plain, savings: { mode: 'PORCENTAJE', value: 1_000 }, fixedIncome: { amountCents: 70_000, frequency: 'SEMANAL', payDays: [], nextPayDate: '2026-12-18' } });
    expect((await home()).savings.monthTargetCents).toBe(Math.round(expectedIncome(profile, '2026-12') / 10));
  });

  it('029: tocar dos veces Guardar no crea dos deudas', async () => {
    const { app, id } = await start(plain);
    const debt = { direction: 'DEBO', person: 'Luis', amountCents: 20_000, dueDate: null, movesCash: true } as const;
    await Promise.all([app.debts.save(id, null, debt, 'd'), app.debts.save(id, null, debt, 'd')]);
    expect(await app.debts.list(id)).toHaveLength(1);
  });
});
