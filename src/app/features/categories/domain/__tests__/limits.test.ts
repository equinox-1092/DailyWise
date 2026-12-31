import { fitLimits, type LimitRow, maxLimit, totalLeft } from '../limits';

const row = (id: number, monthlyBudgetCents: number, spentCents = 0, name = `c${id}`): LimitRow => ({ id, name, monthlyBudgetCents, spentCents });
const apply = (rows: LimitRow[], target: number) => {
  const next = new Map(fitLimits(rows, target).map((x) => [x.id, x.monthlyBudgetCents]));
  return rows.map((r) => ({ ...r, monthlyBudgetCents: next.get(r.id) ?? r.monthlyBudgetCents }));
};

describe('límites de las categorías', () => {
  it('con S/ 100 no deja asignar S/ 200, y descuenta lo ya asignado en otras', () => {
    expect(maxLimit([row(1, 0)], 1, 10_000)).toBe(10_000);
    expect(maxLimit([row(1, 0), row(2, 7_000, 1_000)], 1, 10_000)).toBe(4_000);
    expect(maxLimit([row(2, 7_000)], null, 10_000)).toBe(3_000);
  });

  it('lo ya gastado no vuelve a pedir dinero, y bajar un límite siempre se puede', () => {
    expect(maxLimit([row(1, 5_000, 3_000)], 1, 2_000)).toBe(5_000);
    expect(maxLimit([row(1, 20_000)], 1, 0)).toBe(20_000);
  });

  it('al ajustar, lo que queda suma justo lo que hay, sin quedar "sin límite" ni tocar los agotados', () => {
    const rows = [row(1, 20_000), row(2, 10_001, 1), row(3, 5_000, 6_000), row(4, 0, 500), row(5, 1)];
    const next = apply(rows, 10_000);
    expect(totalLeft(next)).toBe(10_000);
    expect(next[2].monthlyBudgetCents).toBe(5_000);
    expect(next[3].monthlyBudgetCents).toBe(0);
    expect(next[4].monthlyBudgetCents).toBeGreaterThan(0);
  });

  it('al repartir lo que falta no baja ninguno', () => {
    const rows = [row(1, 20_000, 19_000), row(2, 10_000), row(3, 5_000, 6_000)];
    const next = apply(rows, 50_000);
    expect(totalLeft(next)).toBe(50_000);
    next.forEach((r, i) => expect(r.monthlyBudgetCents).toBeGreaterThanOrEqual(rows[i].monthlyBudgetCents));
  });

  it('sin límites puestos usa el reparto sugerido', () => {
    const next = apply([row(1, 0, 0, 'Comida'), row(2, 0, 0, 'Servicios')], 45_000);
    expect(next.map((r) => r.monthlyBudgetCents)).toEqual([35_000, 10_000]);
  });
});
