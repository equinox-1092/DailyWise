import type { Category } from '@/app/features/categories/domain/category';
import type { MonthTotals } from '@/app/features/movements/domain/movement-repository';
import { buildAdvice, MAX_ADVICE } from '@/app/features/insights/domain/advice';
import { weeklySummary, weekRanges } from '@/app/features/insights/domain/weekly-summary';

/** byCategory: [id, gastado, parte de pagos fijos]. */
const totals = (expenseCents: number, byCategory: [number, number, number?][] = [], unnecessaryCents = 0): MonthTotals => ({
  incomeCents: 0,
  expenseCents,
  unnecessaryCents,
  fixedCents: byCategory.reduce((sum, [, , fixed = 0]) => sum + fixed, 0),
  byCategory: byCategory.map(([categoryId, spentCents, fixedCents = 0]) => ({ categoryId, spentCents, fixedCents })),
});

const cat = (id: number, monthlyBudgetCents: number, archived = false): Category => ({
  id, name: `C${id}`, icon: 'tag', monthlyBudgetCents, sortOrder: id, archived,
});

describe('semana', () => {
  it('compara de lunes a hoy contra los mismos días de la semana pasada', () => {
    // 16/12/2026 es miércoles.
    expect(weekRanges('2026-12-16')).toEqual({
      current: { from: '2026-12-14', to: '2026-12-16' },
      previous: { from: '2026-12-07', to: '2026-12-09' },
    });
    // El lunes compara solo el lunes; cruza el año sin problema.
    expect(weekRanges('2027-01-04').previous).toEqual({ from: '2026-12-28', to: '2026-12-28' });
    expect(weekRanges('2027-01-03').current.from).toBe('2026-12-28');
  });

  it('resume el cambio, la categoría principal y la que más subió', () => {
    const w = weeklySummary(weekRanges('2026-12-16'), totals(15_000, [[1, 9_000], [2, 6_000]]), totals(10_000, [[1, 8_000], [2, 2_000]]));
    expect(w).toMatchObject({ changeCents: 5_000, topCategory: { categoryId: 1, spentCents: 9_000 }, biggestRise: { categoryId: 2, riseCents: 4_000 }, biggestDrop: null });
    const down = weeklySummary(weekRanges('2026-12-16'), totals(3_000, [[1, 3_000]]), totals(10_000, [[1, 8_000], [2, 2_000]]));
    expect(down).toMatchObject({ biggestRise: null, biggestDrop: { categoryId: 1, dropCents: 5_000 } });
    // Primera semana: no hay con qué comparar, así que nada "subió".
    expect(weeklySummary(weekRanges('2026-12-16'), totals(200, [[1, 200]]), totals(0)).biggestRise).toBeNull();
  });
});

describe('consejos', () => {
  const ranges = weekRanges('2026-12-16');
  const quietWeek = weeklySummary(ranges, totals(0), totals(0));

  it('sin datos no inventa consejos', () => {
    expect(buildAdvice({ today: '2026-12-16', week: quietWeek, categories: [cat(1, 50_000)], monthByCategory: [] })).toEqual([]);
  });

  it('ritmo de una categoría: proyecta al fin de mes con lo gastado, solo si aún no se pasó', () => {
    // Día 16 de 31: S/ 300 gastados → S/ 581.25 proyectado, presupuesto S/ 500.
    const advice = buildAdvice({ today: '2026-12-16', week: quietWeek, categories: [cat(1, 50_000), cat(2, 10_000)], monthByCategory: [{ categoryId: 1, spentCents: 30_000, fixedCents: 0 }, { categoryId: 2, spentCents: 12_000, fixedCents: 0 }] });
    expect(advice).toEqual([{ kind: 'RITMO_CATEGORIA', categoryId: 1, spentCents: 30_000, projectedCents: 58_125, budgetCents: 50_000, daysLeft: 15 }]);
  });

  it('ritmo: con menos de 7 días del mes no proyecta', () => {
    expect(buildAdvice({ today: '2026-12-03', week: quietWeek, categories: [cat(1, 10_000)], monthByCategory: [{ categoryId: 1, spentCents: 9_000, fixedCents: 0 }] })).toEqual([]);
  });

  it('la semana sube al menos 25 % y S/ 20: cita la categoría que más subió', () => {
    const week = weeklySummary(ranges, totals(15_000, [[1, 9_000], [2, 6_000]]), totals(10_000, [[1, 8_000], [2, 2_000]]));
    expect(buildAdvice({ today: '2026-12-16', week, categories: [], monthByCategory: [] })).toEqual([
      { kind: 'SEMANA_SUBE', changeCents: 5_000, categoryId: 2, riseCents: 4_000 },
    ]);
    // +S/ 15 es ruido aunque sea +30 %.
    const small = weeklySummary(ranges, totals(6_500), totals(5_000));
    expect(buildAdvice({ today: '2026-12-16', week: small, categories: [], monthByCategory: [] })).toEqual([]);
  });

  it('innecesario de la semana: al menos S/ 20 y 20 % del gasto', () => {
    const week = weeklySummary(ranges, totals(10_000, [], 2_500), totals(0));
    expect(buildAdvice({ today: '2026-12-16', week, categories: [], monthByCategory: [] })).toEqual([{ kind: 'INNECESARIO_SEMANA', unnecessaryCents: 2_500 }]);
  });

  it('la semana baja: reconoce lo que ahorró', () => {
    const week = weeklySummary(ranges, totals(5_000), totals(10_000));
    expect(buildAdvice({ today: '2026-12-16', week, categories: [], monthByCategory: [] })).toEqual([{ kind: 'SEMANA_BAJA', savedCents: 5_000 }]);
  });

  it('los pagos fijos no cuentan como hábito: el alquiler de una semana no dispara "sube" ni "baja"', () => {
    // Semana con el alquiler (S/ 800) y la anterior sin él; el gasto diario es el mismo.
    const withRent = weeklySummary(ranges, totals(90_000, [[1, 10_000], [2, 80_000, 80_000]]), totals(10_000, [[1, 10_000]]));
    expect(withRent).toMatchObject({ dailyCents: 10_000, fixedCents: 80_000, changeCents: 0, topCategory: { categoryId: 1 } });
    expect(buildAdvice({ today: '2026-12-16', week: withRent, categories: [], monthByCategory: [] })).toEqual([]);
    const after = weeklySummary(ranges, totals(10_000, [[1, 10_000]]), totals(90_000, [[1, 10_000], [2, 80_000, 80_000]]));
    expect(buildAdvice({ today: '2026-12-16', week: after, categories: [], monthByCategory: [] })).toEqual([]);
  });

  it('ritmo: un pago fijo de la categoría se suma tal cual, no se proyecta', () => {
    // Servicios: alquiler S/ 800 el día 1, presupuesto S/ 1 000. Proyectarlo daría S/ 1 550.
    const advice = buildAdvice({
      today: '2026-12-16',
      week: quietWeek,
      categories: [cat(2, 100_000)],
      monthByCategory: [{ categoryId: 2, spentCents: 80_000, fixedCents: 80_000 }],
    });
    expect(advice).toEqual([]);
  });

  it('como máximo 3, en orden fijo', () => {
    const week = weeklySummary(ranges, totals(20_000, [[1, 20_000]], 10_000), totals(10_000, [[1, 10_000]]));
    const advice = buildAdvice({ today: '2026-12-16', week, categories: [cat(1, 50_000)], monthByCategory: [{ categoryId: 1, spentCents: 40_000, fixedCents: 0 }] });
    expect(advice.map((a) => a.kind)).toEqual(['RITMO_CATEGORIA', 'SEMANA_SUBE', 'INNECESARIO_SEMANA']);
    expect(advice.length).toBeLessThanOrEqual(MAX_ADVICE);
  });
});
