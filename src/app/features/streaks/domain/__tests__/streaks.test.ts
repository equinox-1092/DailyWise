import { addDays } from '@/app/shared/domain/calendar';
import { type DayFacts, dayOutcome, evaluateDays, PROTECTORS_PER_MONTH } from '../daily-streak';
import { firstMonthForMonthlyStreak, monthOutcome, nextMonthlyStreak } from '../monthly-streak';

const ok = (date: string): DayFacts => ({ date, budgetCents: 5_000, spentCents: 3_000, hasMovements: true, confirmedNoSpend: false });
const over = (date: string): DayFacts => ({ ...ok(date), spentCents: 6_000 });
const empty = (date: string): DayFacts => ({ date, budgetCents: null, spentCents: 0, hasMovements: false, confirmedNoSpend: false });
const range = (from: string, n: number, make: (d: string) => DayFacts) =>
  Array.from({ length: n }, (_, i) => make(addDays(from, i)));

describe('día de la racha', () => {
  it('cumple si gasta igual o menos que su presupuesto', () => {
    expect(dayOutcome(ok('2026-12-01'))).toBe('CUMPLIDO');
    expect(dayOutcome({ ...ok('2026-12-01'), spentCents: 5_000 })).toBe('CUMPLIDO');
    expect(dayOutcome(over('2026-12-01'))).toBe('EXCEDIDO');
  });

  it('un día sin movimientos solo cuenta con "Hoy no gasté"', () => {
    expect(dayOutcome(empty('2026-12-01'))).toBe('SIN_REGISTRO');
    expect(dayOutcome({ ...empty('2026-12-01'), confirmedNoSpend: true })).toBe('CUMPLIDO');
  });

  it('con presupuesto S/ 0 (faltante), solo un día sin gasto cumple', () => {
    expect(dayOutcome({ ...ok('2026-12-01'), budgetCents: 0, spentCents: 0 })).toBe('CUMPLIDO');
    expect(dayOutcome({ ...ok('2026-12-01'), budgetCents: 0, spentCents: 1 })).toBe('EXCEDIDO');
  });

  it('un ingreso sin gastos cuenta como día con movimientos', () => {
    expect(dayOutcome({ ...ok('2026-12-01'), spentCents: 0 })).toBe('CUMPLIDO');
  });
});

describe('racha diaria y protectores', () => {
  it('suma días cumplidos y sigue la racha anterior', () => {
    const run = evaluateDays(range('2026-12-01', 5, ok), 3);
    expect(run.streak).toBe(8);
    expect(run.best).toBe(8);
  });

  it('usa hasta 2 protectores por mes; el tercer fallo corta la racha', () => {
    const days = [ok('2026-12-01'), over('2026-12-02'), empty('2026-12-03'), ok('2026-12-04'), over('2026-12-05'), ok('2026-12-06')];
    const run = evaluateDays(days, 0);
    expect(run.days.map((d) => d.protected)).toEqual([false, true, true, false, false, false]);
    expect(run.days.map((d) => d.streak)).toEqual([1, 1, 1, 2, 0, 1]);
    expect(run.protectorsUsed).toBe(PROTECTORS_PER_MONTH);
    expect(run.best).toBe(2);
  });

  it('cumple, luego dos días protegidos: la racha se conserva en 1', () => {
    const days = [ok('2026-12-01'), over('2026-12-02'), empty('2026-12-03')];
    expect(evaluateDays(days, 0).streak).toBe(1);
  });

  it('no gasta protectores si no hay racha que salvar', () => {
    const run = evaluateDays([over('2026-12-01'), ok('2026-12-02')], 0);
    expect(run.days[0].protected).toBe(false);
    expect(run.protectorsUsed).toBe(0);
  });

  it('los protectores se reinician al cambiar de mes', () => {
    const days = [over('2026-11-29'), over('2026-11-30'), over('2026-12-01'), ok('2026-12-02')];
    const run = evaluateDays(days, 10);
    expect(run.days.map((d) => d.protected)).toEqual([true, true, true, false]);
    expect(run.streak).toBe(11);
    expect(run.protectorsUsed).toBe(1);
  });

  it('recalcular el mes tras editar un día pasado reasigna los protectores en orden de fecha', () => {
    const before = [ok('2026-12-01'), over('2026-12-02'), ok('2026-12-03'), over('2026-12-04'), over('2026-12-05')];
    expect(evaluateDays(before, 0).days.map((d) => d.protected)).toEqual([false, true, false, true, false]);
    // El 02/12 se corrige y ya no excede: el protector pasa al 05/12 y la racha sobrevive.
    const after = before.map((d) => (d.date === '2026-12-02' ? ok(d.date) : d));
    const run = evaluateDays(after, 0);
    expect(run.days.map((d) => d.protected)).toEqual([false, false, false, true, true]);
    expect(run.streak).toBe(3);
  });

  it('lo anotado tarde no rescata el día, pero un exceso sí cuenta', () => {
    expect(dayOutcome({ ...ok('2026-12-01'), late: true })).toBe('SIN_REGISTRO');
    expect(dayOutcome({ ...over('2026-12-01'), late: true })).toBe('EXCEDIDO');
    expect(dayOutcome({ ...ok('2026-12-01'), late: true, confirmedNoSpend: true })).toBe('CUMPLIDO');
  });

  it('sin días que evaluar conserva la racha anterior', () => {
    expect(evaluateDays([], 4)).toEqual({ days: [], streak: 4, best: 4, protectorsUsed: 0 });
  });
});

describe('racha mensual', () => {
  it('cumple con el ahorro igual o mayor a la meta al cierre', () => {
    expect(monthOutcome({ incomeCents: 300_000, savedCents: 30_000, targetCents: 30_000 })).toBe('CUMPLIDO');
    expect(monthOutcome({ incomeCents: 300_000, savedCents: 29_999, targetCents: 30_000 })).toBe('NO_CUMPLIDO');
  });

  it('un mes sin ingresos corta la racha, salvo que se haya ahorrado la meta', () => {
    expect(monthOutcome({ incomeCents: 0, savedCents: 50_000, targetCents: 50_000 })).toBe('CUMPLIDO');
    const outcome = monthOutcome({ incomeCents: 0, savedCents: 0, targetCents: 0 });
    expect(outcome).toBe('SIN_INGRESOS');
    expect(nextMonthlyStreak(4, outcome)).toBe(0);
    expect(nextMonthlyStreak(4, 'CUMPLIDO')).toBe(5);
  });

  it('con una meta de 0 el mes no se evalúa: la racha ni sube ni se corta', () => {
    const outcome = monthOutcome({ incomeCents: 300_000, savedCents: 0, targetCents: 0 });
    expect(outcome).toBeNull();
    expect(nextMonthlyStreak(4, outcome)).toBe(4);
  });

  it('empieza el primer mes completo después de configurar', () => {
    expect(firstMonthForMonthlyStreak('2026-12-01')).toBe('2026-12');
    expect(firstMonthForMonthlyStreak('2026-12-16')).toBe('2027-01');
  });
});
