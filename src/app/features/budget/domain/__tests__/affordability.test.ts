import { canAfford } from '../affordability';
import type { DailyBudgetInputs } from '../daily-budget';

// Mañana: (1 000 − 100 ahorro − 200 fijos − 50 colchón) / 13 = 50.00 por día.
const tomorrow: DailyBudgetInputs = {
  date: '2026-12-17',
  availableCents: 100_000,
  pendingSavingsCents: 10_000,
  pendingFixedCents: 20_000,
  cushionCents: 5_000,
  daysToCover: 13,
  windowEnd: '2026-12-29',
  windowReason: 'PROXIMO_COBRO',
  salaryCents: 0,
  period: null,
};

describe('¿Me alcanza?', () => {
  it('cabe en lo que queda hoy: verde y mañana no cambia lo que ya no estaba', () => {
    const r = canAfford(3_000, 4_000, tomorrow);
    expect(r).toMatchObject({ light: 'VERDE', reason: 'CABE_HOY', tomorrowBeforeCents: 5_000, tomorrowAfterCents: 4_769 });
  });

  it('no cabe hoy pero mañana sigue habiendo presupuesto: amarillo con el antes y el después', () => {
    // (870 − 300 − 50) / 13 = 40.00
    expect(canAfford(13_000, 4_000, tomorrow)).toMatchObject({
      light: 'AMARILLO',
      reason: 'AJUSTA_MANANA',
      tomorrowBeforeCents: 5_000,
      tomorrowAfterCents: 4_000,
    });
  });

  it('si ya te pasaste hoy, ni lo más barato cabe hoy', () => {
    expect(canAfford(100, -500, tomorrow).reason).toBe('AJUSTA_MANANA');
  });

  it('dejaría mañana en 0 o tocaría el ahorro o los pagos fijos: rojo', () => {
    expect(canAfford(65_000, 4_000, tomorrow)).toMatchObject({ light: 'ROJO', reason: 'TOCA_RESERVADO', tomorrowAfterCents: 0 });
    expect(canAfford(70_000, 4_000, tomorrow).reason).toBe('TOCA_RESERVADO');
  });

  it('mañana ya estaba en 0 (víspera del cobro): rojo, pero lo pequeño que cabe hoy sigue en verde', () => {
    const eve = { ...tomorrow, availableCents: 30_000 }; // 300 − 100 − 200 − 50 < 0
    expect(canAfford(5_000, 4_000, eve)).toMatchObject({ light: 'ROJO', reason: 'MANANA_EN_CERO', tomorrowBeforeCents: 0 });
    expect(canAfford(1_000, 4_000, eve).light).toBe('VERDE');
  });

  it('cuesta más que todo lo disponible: rojo', () => {
    expect(canAfford(100_001, 4_000, tomorrow)).toMatchObject({ light: 'ROJO', reason: 'NO_ALCANZA' });
  });
});
