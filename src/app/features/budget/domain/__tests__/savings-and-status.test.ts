import { type MonthFacts, monthlySavingsTarget, reservable, savingsDueSoFar, settleMonth, syncSavings } from '@/app/features/budget/domain/savings';
import { categoryLight, dayStatus } from '@/app/features/budget/domain/traffic-light';
import { fixedProfile, variableProfile } from './fixtures';

const facts = (over: Partial<MonthFacts>): MonthFacts => ({ carriedCents: 0, advanceCents: 0, waivedCents: 0, countedCents: 0, incomeCents: 0, lateIncomeCents: 0, nextIncomeCents: 0, graceIncomeCents: 0, setAsideCents: 0, ...over });

describe('meta de ahorro', () => {
  const pendingSavings = (p: Parameters<typeof settleMonth>[0], incomeCents: number, setAsideCents: number) => settleMonth(p, '2026-12', facts({ incomeCents, setAsideCents })).pendingCents;

  it('fijo en %: sobre el equivalente mensual del sueldo', () => {
    expect(monthlySavingsTarget(fixedProfile(), 0)).toBe(30_000);
    const weekly = fixedProfile({ frequency: 'SEMANAL', payDays: [] });
    // 3 000 × 52 / 12 = 13 000 → 10 % = 1 300
    expect(monthlySavingsTarget(weekly, 0)).toBe(130_000);
  });

  it('fijo: se reserva en proporción a lo cobrado', () => {
    const p = fixedProfile({}, { savings: { mode: 'MONTO', value: 30_000 } });
    expect(savingsDueSoFar(p, 0)).toBe(0);
    expect(savingsDueSoFar(p, 150_000)).toBe(15_000);
    expect(savingsDueSoFar(p, 400_000)).toBe(30_000); // nunca más que la meta
    expect(pendingSavings(p, 150_000, 10_000)).toBe(5_000);
    expect(pendingSavings(p, 150_000, 20_000)).toBe(0); // apartar de más no da negativo
  });

  it('variable: % de cada ingreso recibido', () => {
    const p = variableProfile(null);
    expect(monthlySavingsTarget(p, 200_000)).toBe(30_000);
    expect(pendingSavings(p, 200_000, 20_000)).toBe(10_000);
    expect(pendingSavings(p, 0, 0)).toBe(0);
  });

  it('% y S/ sincronizados', () => {
    expect(syncSavings({ percent: 1_000 }, 300_000)).toEqual({ percent: 1_000, amountCents: 30_000 });
    expect(syncSavings({ amountCents: 45_000 }, 300_000)).toEqual({ percent: 1_500, amountCents: 45_000 });
  });
});

describe('el ahorro, mes a mes', () => {
  const p = fixedProfile({}, { savings: { mode: 'MONTO', value: 30_000 } });
  const settle = (over: Partial<MonthFacts>) => settleMonth(p, '2026-12', facts(over));

  it('lo apartado paga primero lo atrasado, después el mes y al final lo que llegó del siguiente', () => {
    const all = { carriedCents: 10_000, incomeCents: 300_000, nextIncomeCents: 300_000 };
    expect(settle(all)).toMatchObject({ arrearsCents: 10_000, pendingCents: 70_000, carry: { carriedCents: 40_000, advanceCents: 0 } });
    expect(settle({ ...all, setAsideCents: 15_000 })).toMatchObject({ arrearsCents: 0, pendingCents: 55_000, doneCents: 5_000 });
    expect(settle({ ...all, setAsideCents: 70_000 })).toMatchObject({ pendingCents: 0, doneCents: 30_000, carry: { carriedCents: 0, advanceCents: 30_000 } });
  });

  it('lo adelantado cumple su mes, y lo soltado no se pide ni lo cumple', () => {
    expect(settle({ advanceCents: 30_000, incomeCents: 300_000 })).toMatchObject({ pendingCents: 0, doneCents: 30_000 });
    expect(settle({ waivedCents: 30_000, incomeCents: 300_000 })).toMatchObject({ pendingCents: 0, doneCents: 0, carry: { carriedCents: 0 } });
  });

  it('dos sueldos en un mes piden el ahorro de los dos; otro ingreso, no', () => {
    expect(settle({ incomeCents: 300_000, lateIncomeCents: 300_000 }).pendingCents).toBe(60_000);
    expect(settle({ incomeCents: 600_000 }).pendingCents).toBe(30_000);
  });

  it('nunca se reserva más de lo que hay', () => {
    expect([reservable(30_000, 5_000), reservable(30_000, -1), reservable(3_000, 5_000)]).toEqual([5_000, 0, 3_000]);
  });
});

describe('semáforo', () => {
  const ok = { budgetCents: 5_000, shortfallCents: 0, spentTodayCents: 1_000, monthExpensesCents: 100_000, monthUnnecessaryCents: 0 };

  it('verde cuando va bien', () => expect(dayStatus(ok).light).toBe('VERDE'));
  it('amarillo desde el 80 % del presupuesto', () =>
    expect(dayStatus({ ...ok, spentTodayCents: 4_000 })).toEqual({ light: 'AMARILLO', reason: 'CERCA_DEL_LIMITE' }));
  it('rojo al superar el presupuesto', () =>
    expect(dayStatus({ ...ok, spentTodayCents: 5_001 }).reason).toBe('SUPERO_PRESUPUESTO'));
  it('rojo con faltante', () => expect(dayStatus({ ...ok, shortfallCents: 1 }).reason).toBe('FALTA_DINERO'));
  it('rojo con Innecesario > 20 %', () =>
    expect(dayStatus({ ...ok, monthUnnecessaryCents: 20_001 }).reason).toBe('INNECESARIO_ALTO'));
  it('amarillo con Innecesario > 10 %', () =>
    expect(dayStatus({ ...ok, monthUnnecessaryCents: 15_000 }).light).toBe('AMARILLO'));
  it('gastar exactamente el presupuesto no es rojo', () =>
    expect(dayStatus({ ...ok, spentTodayCents: 5_000 }).light).toBe('AMARILLO'));

  it('por categoría', () => {
    expect(categoryLight(7_900, 10_000)).toBe('VERDE');
    expect(categoryLight(8_000, 10_000)).toBe('AMARILLO');
    expect(categoryLight(10_001, 10_000)).toBe('ROJO');
    expect(categoryLight(5_000, 0)).toBe('VERDE');
  });
});
