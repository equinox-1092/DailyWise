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

  it('ingreso variable sin estimado: hasta fin de mes', () => {
    const w = budgetWindow(variableProfile(null), '2026-12-10');
    expect(w).toEqual({ endDate: '2026-12-31', days: 22, reason: 'FIN_DE_MES', fixedPaymentsUntil: '2026-12-31' });
  });

  it('ingreso variable con estimado: días hasta el cobro, pero fijos hasta fin de mes', () => {
    const w = budgetWindow(variableProfile('2026-12-18'), '2026-12-12');
    expect(w.days).toBe(6);
    expect(w.fixedPaymentsUntil).toBe('2026-12-31');
  });

  it('estimado vencido (no llegó el cobro): vuelve a fin de mes', () => {
    const w = budgetWindow(variableProfile('2026-12-05'), '2026-12-12');
    expect(w.reason).toBe('FIN_DE_MES');
    expect(w.days).toBe(20);
  });

  it('último día del mes: al menos 1 día', () => {
    expect(budgetWindow(variableProfile(null), '2027-02-28').days).toBe(1);
  });
});
