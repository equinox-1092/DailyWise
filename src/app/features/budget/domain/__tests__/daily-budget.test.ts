import { budgetWindow } from '@/app/features/budget/domain/budget-window';
import { computeDailyBudget, type DailyBudgetInputs, proposeAdjustments, remainingToday, surplusCents } from '@/app/features/budget/domain/daily-budget';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { fixedProfile, variableProfile } from './fixtures';

const budgetFor = (
  profile: FinancialProfile,
  today: string,
  money: { available: number; savings: number; fixed: number },
) => {
  const w = budgetWindow(profile, today);
  return computeDailyBudget({
    date: today,
    availableCents: money.available,
    pendingSavingsCents: money.savings,
    pendingFixedCents: money.fixed,
    cushionCents: profile.cushionCents,
    daysToCover: w.days,
    windowEnd: w.endDate,
    windowReason: w.reason,
    salaryCents: 0,
    period: null,
  });
};

const base: DailyBudgetInputs = {
  date: '2026-12-01',
  availableCents: 150_000,
  pendingSavingsCents: 20_000,
  pendingFixedCents: 45_000,
  cushionCents: 10_000,
  daysToCover: 15,
  windowEnd: '2026-12-15',
  windowReason: 'PROXIMO_COBRO',
  salaryCents: 0,
  period: null,
};

describe('presupuesto diario: ejemplos del documento (4 combinaciones)', () => {
  it('A. fijo + gastos fijos → S/ 102.85', () => {
    const b = budgetFor(fixedProfile(), '2026-12-16', { available: 190_000, savings: 20_000, fixed: 21_000 });
    expect(b.daysToCover).toBe(14);
    expect(b.budgetCents).toBe(10_285);
  });

  it('B. fijo quincenal + fluctuantes → S/ 66.37', () => {
    const profile = fixedProfile(
      { frequency: 'QUINCENAL', payDays: [15, 31], anchorDate: '2026-12-31' },
      { expenseStyle: 'FLUCTUANTES', cushionCents: 12_000 },
    );
    const b = budgetFor(profile, '2026-12-20', { available: 90_000, savings: 0, fixed: 4_990 });
    expect(b.daysToCover).toBe(11);
    expect(b.budgetCents).toBe(6_637);
  });

  it('C. variable + gastos fijos → S/ 12.00 en 30 días', () => {
    const profile = variableProfile(null, { expenseStyle: 'FIJOS' });
    const b = budgetFor(profile, '2026-12-10', { available: 130_000, savings: 10_000, fixed: 69_000 });
    expect(b.daysToCover).toBe(30);
    expect(b.budgetCents).toBe(1_200);
  });

  it('D. variable + fluctuantes, negativo → S/ 0 y falta S/ 110 en total', () => {
    const profile = variableProfile('2026-12-18', { cushionCents: 10_000 });
    const b = budgetFor(profile, '2026-12-12', { available: 40_000, savings: 6_000, fixed: 35_000 });
    expect(b.daysToCover).toBe(7);
    expect(b.budgetCents).toBe(0);
    expect(b.shortfallCents).toBe(11_000);
  });
});

describe('reglas del presupuesto', () => {
  it('el saldo no usado pasa a los días siguientes', () => {
    const day1 = computeDailyBudget(base);
    expect(day1.budgetCents).toBe(5_000);
    // Día 1 gasta S/ 30: el día 2 parte del saldo real
    const day2 = computeDailyBudget({ ...base, date: '2026-12-02', availableCents: 147_000, daysToCover: 14 });
    expect(day2.budgetCents).toBe(5_142);
  });

  it('pagar un fijo reservado no cambia el presupuesto (no se cuenta dos veces)', () => {
    const before = computeDailyBudget({ ...base, availableCents: 147_000, daysToCover: 13 });
    const afterPaying = computeDailyBudget({
      ...base,
      availableCents: 147_000 - 12_000,
      pendingFixedCents: 45_000 - 12_000,
      daysToCover: 13,
    });
    expect(afterPaying.budgetCents).toBe(before.budgetCents);
    expect(afterPaying.budgetCents).toBe(5_538);
  });

  it('apartar ahorro no cambia el presupuesto (no se cuenta dos veces)', () => {
    const before = computeDailyBudget(base);
    const after = computeDailyBudget({ ...base, availableCents: 140_000, pendingSavingsCents: 10_000 });
    expect(after.budgetCents).toBe(before.budgetCents);
  });

  it('redondea hacia abajo: la suma de días nunca supera lo libre', () => {
    const b = computeDailyBudget({ ...base, availableCents: 75_001 + 20_000 + 45_000 + 10_000, daysToCover: 3 });
    expect(b.budgetCents).toBe(25_000);
    expect(b.budgetCents * 3).toBeLessThanOrEqual(b.freeCents);
  });

  it('exactamente 0 libre no es faltante', () => {
    const b = computeDailyBudget({ ...base, availableCents: 75_000 });
    expect(b.budgetCents).toBe(0);
    expect(b.shortfallCents).toBe(0);
  });

  it('días a cubrir 0 o negativo se trata como 1', () => {
    expect(computeDailyBudget({ ...base, daysToCover: 0 }).budgetCents).toBe(75_000);
  });

  it('calcula lo que queda hoy, incluso negativo', () => {
    expect(remainingToday({ budgetCents: 5_000 }, 6_000)).toBe(-1_000);
  });

  it('propone ajustes que cubren exactamente el faltante', () => {
    const b = computeDailyBudget({ ...base, availableCents: 40_000, pendingSavingsCents: 6_000, pendingFixedCents: 35_000 });
    expect(b.shortfallCents).toBe(11_000);
    expect(proposeAdjustments(b)).toEqual([
      { kind: 'REDUCIR_COLCHON', byCents: 10_000 },
      { kind: 'POSPONER_AHORRO', byCents: 1_000 },
    ]);
  });
});

describe('tope del día (sueldo fijo)', () => {
  // Libre 750 y ya se gastaron 750 en 30 días: un día normal es 50, el tope 75.
  const late: DailyBudgetInputs = { ...base, daysToCover: 1, period: { spentCents: 75_000, days: 30 } };

  it('en la víspera del cobro no ofrece de golpe todo lo que queda', () => {
    const b = computeDailyBudget(late);
    expect(b).toMatchObject({ freeCents: 75_000, budgetCents: 7_500 });
    expect(surplusCents(b)).toBe(67_500);
  });

  it('quien gasta su monto cada día no lo nota', () => {
    let free = 300_000;
    for (let left = 30; left > 0; left--) {
      const b = computeDailyBudget({ ...base, availableCents: free + 75_000, daysToCover: left, period: { spentCents: 300_000 - free, days: 30 } });
      expect(b.budgetCents).toBe(10_000);
      expect(surplusCents(b)).toBe(0);
      free -= b.budgetCents;
    }
  });

  it('si falta dinero no hay sobrante', () => expect(surplusCents(computeDailyBudget({ ...late, availableCents: 10_000 }))).toBe(0));
});
