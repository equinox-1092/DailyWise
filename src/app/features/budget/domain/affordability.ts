import type { Cents } from '@/app/shared/domain/money';
import type { TrafficLight } from '@/app/shared/domain/traffic-light';
import { computeDailyBudget, type DailyBudgetInputs } from './daily-budget';

export type AffordReason = 'CABE_HOY' | 'AJUSTA_MANANA' | 'TOCA_RESERVADO' | 'MANANA_EN_CERO' | 'NO_ALCANZA';

export interface Affordability {
  light: TrafficLight;
  reason: AffordReason;
  priceCents: Cents;
  remainingTodayCents: Cents;
  /** Presupuesto de mañana sin la compra y con ella. */
  tomorrowBeforeCents: Cents;
  tomorrowAfterCents: Cents;
}

/**
 * Simula una compra hecha hoy, sin guardar nada.
 * `tomorrow` son las entradas del presupuesto de mañana con lo registrado hasta hoy.
 * - Cabe en lo que queda hoy: verde.
 * - No cabe hoy, pero mañana sigue habiendo presupuesto sin tocar lo reservado: amarillo.
 * - Usaría dinero reservado (ahorro, pagos fijos, colchón) o supera lo disponible: rojo.
 * - Mañana ya estaba en 0 sin la compra (p. ej. la víspera del cobro): rojo, sin culpar a la compra.
 */
export const canAfford = (priceCents: Cents, remainingTodayCents: Cents, tomorrow: DailyBudgetInputs): Affordability => {
  const before = computeDailyBudget(tomorrow);
  const after = computeDailyBudget({ ...tomorrow, availableCents: tomorrow.availableCents - priceCents });
  const base = {
    priceCents,
    remainingTodayCents,
    tomorrowBeforeCents: before.budgetCents,
    tomorrowAfterCents: after.budgetCents,
  };
  if (priceCents > tomorrow.availableCents) return { ...base, light: 'ROJO', reason: 'NO_ALCANZA' };
  if (priceCents <= remainingTodayCents) return { ...base, light: 'VERDE', reason: 'CABE_HOY' };
  if (before.budgetCents <= 0) return { ...base, light: 'ROJO', reason: 'MANANA_EN_CERO' };
  if (after.shortfallCents > 0 || after.budgetCents <= 0) return { ...base, light: 'ROJO', reason: 'TOCA_RESERVADO' };
  return { ...base, light: 'AMARILLO', reason: 'AJUSTA_MANANA' };
};
