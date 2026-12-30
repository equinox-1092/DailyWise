/** Lo que se tiene al empezar puede traer ahorros y el último sueldo: ni uno ni otro se reparten entero entre los días. */
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import { previewSetup } from '@/app/features/onboarding/domain/setup-preview';
import { draftA, setupApp } from './test-app';

jest.mock('expo-sqlite', () => ({}));

const TODAY = '2026-12-16';
/** S/ 300 ahorrados + un sueldo de S/ 1,230 que cobró hoy. */
const draft: SetupDraft = {
  ...draftA,
  fixedIncome: { amountCents: 123_000, frequency: 'MENSUAL', payDays: [16], nextPayDate: TODAY },
  fixedPayments: [],
  cushionCents: 6_150,
  openingBalanceCents: 153_000,
};
const full = { ...draft, alreadySavedCents: 30_000, hasLastSalary: true };

const start = async (d: SetupDraft) => {
  const app = setupApp();
  const { id } = await app.auth.register('ana', 'clave1234');
  const profile = await app.onboarding.completeSetup(id, d);
  return { app, id, profile, home: () => app.budget.home(id, profile) };
};

it('separa lo ahorrado y reserva el ahorro del último sueldo desde el primer día', async () => {
  const { home } = await start(full);
  const { budget, balanceCents, savings } = await home();
  expect(budget).toMatchObject({ availableCents: 123_000, pendingSavingsCents: 12_300, freeCents: 104_550, daysToCover: 31, budgetCents: 3_372 });
  expect(balanceCents).toBe(153_000);
  expect(savings).toMatchObject({ savedBeforeTodayCents: 30_000, totalSavedCents: 30_000, pendingNowCents: 12_300 });
  // Lo que ya tenía no cumple la meta de este mes.
  expect(savings.setAsideThisMonthCents).toBe(0);
});

it('el resumen de la configuración muestra el mismo número que Inicio', async () => {
  const { home } = await start(full);
  expect(previewSetup(full, TODAY).budget).toMatchObject({ budgetCents: (await home()).budget.budgetCents, pendingSavingsCents: 12_300 });
});

it('sin responder, todo sigue como antes', async () => {
  const { home, profile } = await start(draft);
  expect(profile).not.toHaveProperty('openingIncomeCents');
  const { budget, salaryDue } = await home();
  expect(budget).toMatchObject({ availableCents: 153_000, pendingSavingsCents: 0, budgetCents: 4_737 });
  expect(salaryDue).toBeNull();
});

it('si ya gastó parte del sueldo, reserva según lo que queda', async () => {
  const { home } = await start({ ...full, openingBalanceCents: 40_000 });
  expect((await home()).budget).toMatchObject({ availableCents: 10_000, pendingSavingsCents: 1_000 });
});

it('si dice que su sueldo no está ahí y hoy es su día de cobro, Inicio pregunta; si dice que sí, no', async () => {
  expect((await (await start({ ...full, hasLastSalary: false })).home()).salaryDue).toEqual({ date: TODAY, amountCents: 123_000 });
  expect((await (await start(full)).home()).salaryDue).toBeNull();
});

it('apartar el ahorro no cambia el monto de mañana, y el mes siguiente vuelve a empezar', async () => {
  const { app, id, profile, home } = await start(full);
  const before = (await home()).tomorrowBudgetCents;
  await app.savings.setAside(id, profile, 12_300);
  expect((await home()).tomorrowBudgetCents).toBe(before);
  app.setDay('2027-01-02');
  expect((await home()).budget).toMatchObject({ pendingSavingsCents: 0, availableCents: 110_700 });
  expect((await home()).savings.incomeThisMonthCents).toBe(0);
});

it('con ingreso variable también separa lo ahorrado', async () => {
  const { home } = await start({ ...draft, incomeType: 'VARIABLE', fixedIncome: undefined, variableIncome: { availableCents: 50_000, savingsPercent: 1_000 }, alreadySavedCents: 20_000 });
  expect((await home()).budget.availableCents).toBe(30_000);
});

it('no acepta tener ahorrado más de lo que tiene', async () => {
  await expect(start({ ...full, alreadySavedCents: 153_001 })).rejects.toMatchObject({ code: 'SALDO_INSUFICIENTE' });
});

it('el respaldo conserva las dos respuestas', async () => {
  const { app, id, profile } = await start(full);
  const before = await app.budget.home(id, profile);
  await app.backup.restore(id, JSON.stringify(await app.backup.build(id)));
  const restored = (await app.onboarding.state(id)).profile!;
  expect(restored.openingIncomeCents).toBe(123_000);
  expect((await app.budget.home(id, restored)).budget).toEqual(before.budget);
});

it('cambiar el perfil después no pierde lo que vino con el saldo inicial', async () => {
  const { app, id, profile } = await start(full);
  const changed = await app.onboarding.changeProfile(id, profile, { ...draft, cushionCents: 0 });
  expect(changed.openingIncomeCents).toBe(123_000);
  expect((await app.budget.home(id, changed)).budget.pendingSavingsCents).toBe(12_300);
});

it('se puede retirar lo que ya tenía ahorrado, sin que suba lo que toca apartar este mes', async () => {
  const { app, id, home } = await start(full);
  await app.savings.withdraw(id, 30_000);
  expect((await home()).savings).toMatchObject({ generalCents: 0, pendingNowCents: 12_300, setAsideThisMonthCents: 0 });
  app.setDay('2026-12-17');
  expect((await home()).budget).toMatchObject({ availableCents: 153_000, pendingSavingsCents: 12_300 });
});
