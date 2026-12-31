import { budgetWindow } from '@/app/features/budget/domain/budget-window';
import { nextPayDateAfter, payDatesBetween } from '@/app/features/budget/domain/financial-profile';
import { fixedProfile, variableProfile } from './fixtures';

describe('próximo cobro', () => {
  it('mensual: el día de cobro inicia un periodo nuevo', () => {
    const s = { frequency: 'MENSUAL' as const, payDays: [30], anchorDate: '2026-12-30' };
    expect(nextPayDateAfter(s, '2026-12-16')).toBe('2026-12-30');
    expect(nextPayDateAfter(s, '2026-12-30')).toBe('2027-01-30');
    // febrero no tiene día 30: se ajusta a fin de mes
    expect(nextPayDateAfter(s, '2027-01-31')).toBe('2027-02-28');
  });

  it('quincenal "15 y fin de mes" cruza el año', () => {
    const s = { frequency: 'QUINCENAL' as const, payDays: [15, 31], anchorDate: '2026-12-15' };
    expect(nextPayDateAfter(s, '2026-12-05')).toBe('2026-12-15');
    expect(nextPayDateAfter(s, '2026-12-20')).toBe('2026-12-31');
    expect(nextPayDateAfter(s, '2026-12-31')).toBe('2027-01-15');
  });

  it('semanal usa el día de la semana del ancla', () => {
    const s = { frequency: 'SEMANAL' as const, payDays: [], anchorDate: '2026-12-04' };
    expect(nextPayDateAfter(s, '2026-12-01')).toBe('2026-12-04');
    expect(nextPayDateAfter(s, '2026-12-04')).toBe('2026-12-11');
    expect(nextPayDateAfter(s, '2026-12-30')).toBe('2027-01-01');
  });

  it('lista fechas de cobro en un rango', () => {
    const s = { frequency: 'QUINCENAL' as const, payDays: [1, 15], anchorDate: '2026-12-15' };
    expect(payDatesBetween(s, '2026-12-01', '2027-01-15')).toEqual([
      '2026-12-01',
      '2026-12-15',
      '2027-01-01',
      '2027-01-15',
    ]);
  });
});

describe('ventana del presupuesto (días a cubrir, incluye hoy)', () => {
  it('ingreso fijo: hasta el día anterior al próximo cobro', () => {
    const w = budgetWindow(fixedProfile(), '2026-12-16');
    expect(w).toEqual({ endDate: '2026-12-29', days: 14, reason: 'PROXIMO_COBRO', fixedPaymentsUntil: '2026-12-29' });
  });

  it('ingreso fijo el mismo día de cobro cubre todo el periodo siguiente', () => {
    const w = budgetWindow(fixedProfile(), '2026-12-30');
    expect(w.endDate).toBe('2027-01-29');
    expect(w.days).toBe(31);
  });

  it('sueldo adelantado: el dinero ya debe durar hasta el cobro siguiente', () => {
    const w = budgetWindow(fixedProfile(), '2026-12-28', { dueOn: null, nextPaid: true, missingCents: 0 });
    expect(w).toMatchObject({ endDate: '2027-01-29', days: 33 });
  });

  it('ingreso variable sin estimado: siempre los próximos 30 días', () => {
    const w = budgetWindow(variableProfile(null), '2026-12-10');
    expect(w).toEqual({ endDate: '2027-01-08', days: 30, reason: 'TREINTA_DIAS', fixedPaymentsUntil: '2027-01-08' });
  });

  it('ingreso variable con estimado: días hasta el cobro, nunca menos de 7, y fijos de los próximos 30', () => {
    expect(budgetWindow(variableProfile('2026-12-25'), '2026-12-12')).toMatchObject({ days: 13, fixedPaymentsUntil: '2027-01-10' });
    expect(budgetWindow(variableProfile('2026-12-13'), '2026-12-12').days).toBe(7);
  });

  it('estimado vencido (no llegó el cobro): vuelve a los 30 días', () => {
    const w = budgetWindow(variableProfile('2026-12-05'), '2026-12-12');
    expect(w.reason).toBe('TREINTA_DIAS');
    expect(w.days).toBe(30);
  });

  it('ingreso variable: el último día del mes no ofrece todo el dinero', () => {
    expect(budgetWindow(variableProfile(null), '2027-02-28').days).toBe(30);
  });
});
