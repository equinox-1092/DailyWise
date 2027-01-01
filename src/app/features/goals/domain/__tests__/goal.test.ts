import { estimateGoal, goalProgress, mainGoal, validateGoal } from '../goal';

describe('metas', () => {
  it('la principal es la elegida; si no hay o se eliminó, la primera por cumplir', () => {
    const done = { id: 1, estimate: { kind: 'LOGRADA' } } as const;
    const laptop = { id: 2, estimate: { kind: 'SIN_RITMO' } } as const;
    const trip = { id: 3, estimate: { kind: 'SIN_RITMO' } } as const;
    const all = [done, laptop, trip];
    expect(mainGoal(all, 3)).toBe(trip);
    expect(mainGoal(all, 1)).toBe(done);
    expect(mainGoal(all, undefined)).toBe(laptop);
    expect(mainGoal(all, 99)).toBe(laptop);
    expect(mainGoal([done], undefined)).toBe(done);
    expect(mainGoal([], 3)).toBeUndefined();
  });

  it('valida nombre y monto, sin duplicados', () => {
    expect(validateGoal({ name: '  Laptop ', targetCents: 250_000 }, [])).toEqual({ name: 'Laptop', targetCents: 250_000 });
    expect(() => validateGoal({ name: ' ', targetCents: 1 }, [])).toThrow('NOMBRE_REQUERIDO');
    expect(() => validateGoal({ name: 'laptop', targetCents: 1 }, ['Laptop'])).toThrow('NOMBRE_DUPLICADO');
    expect(() => validateGoal({ name: 'Viaje', targetCents: 0 }, [])).toThrow('MONTO_INVALIDO');
    expect(() => validateGoal({ name: 'Viaje', targetCents: -500 }, [])).toThrow('MONTO_INVALIDO');
  });

  it('el progreso va de 0 a 1', () => {
    expect(goalProgress({ savedCents: 50_000, targetCents: 200_000 })).toBe(0.25);
    expect(goalProgress({ savedCents: 300_000, targetCents: 200_000 })).toBe(1);
  });

  it('estima la fecha con el ritmo de los últimos 90 días', () => {
    // S/ 300 en 90 días (S/ 100 cada 30): faltan S/ 700 → 210 días.
    const contributions = [
      { date: '2026-09-18', amountCents: 10_000 },
      { date: '2026-10-18', amountCents: 10_000 },
      { date: '2026-11-17', amountCents: 10_000 },
    ];
    const estimate = estimateGoal({ savedCents: 30_000, targetCents: 100_000 }, contributions, '2026-12-16');
    expect(estimate).toEqual({ kind: 'FECHA', date: '2027-07-14' });
  });

  it('un solo aporte reciente se mide sobre 30 días, no sobre 1', () => {
    // S/ 100 hoy → S/ 100 cada 30 días; faltan S/ 900 → 270 días.
    const estimate = estimateGoal({ savedCents: 10_000, targetCents: 100_000 }, [{ date: '2026-12-16', amountCents: 10_000 }], '2026-12-16');
    expect(estimate).toEqual({ kind: 'FECHA', date: '2027-09-12' });
  });

  it('con céntimos hacia una meta enorme dice que falta demasiado, no una fecha imposible', () => {
    expect(estimateGoal({ savedCents: 1, targetCents: 100_000_000 }, [{ date: '2026-12-16', amountCents: 1 }], '2026-12-16')).toEqual({ kind: 'MUY_LEJOS' });
  });

  it('sin aportes o con retiros que anulan el ritmo no hay fecha; completa está lograda', () => {
    expect(estimateGoal({ savedCents: 0, targetCents: 100_000 }, [], '2026-12-16')).toEqual({ kind: 'SIN_RITMO' });
    const netZero = [{ date: '2026-12-01', amountCents: 10_000 }, { date: '2026-12-10', amountCents: -10_000 }];
    expect(estimateGoal({ savedCents: 0, targetCents: 100_000 }, netZero, '2026-12-16')).toEqual({ kind: 'SIN_RITMO' });
    expect(estimateGoal({ savedCents: 100_000, targetCents: 100_000 }, [], '2026-12-16')).toEqual({ kind: 'LOGRADA' });
  });
});
