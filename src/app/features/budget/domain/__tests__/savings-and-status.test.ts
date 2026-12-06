import { monthlySavingsTarget, pendingSavings, savingsDueSoFar, syncSavings } from '@/app/features/budget/domain/savings';
import { categoryLight, dayStatus } from '@/app/features/budget/domain/traffic-light';
import { fixedProfile, variableProfile } from './fixtures';

describe('meta de ahorro', () => {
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
