import type { LocalDate } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { WindowReason } from './budget-window';

/** Con qué se calcula un día. Lo gastado ese mismo día no está descontado: baja lo que queda, no el monto. */
export interface DailyBudgetInputs {
  date: LocalDate;
  /** Saldo real menos lo apartado (ahorro y metas). */
  availableCents: Cents;
  pendingSavingsCents: Cents;
  /** Pagos fijos, tarjetas y deudas que vencen dentro del periodo. */
  pendingFixedCents: Cents;
  cushionCents: Cents;
  daysToCover: number;
  windowEnd: LocalDate;
  windowReason: WindowReason;
  /** Lo cobrado ese mismo día, que ya está en `availableCents`. */
  salaryCents: Cents;
  /** Con sueldo fijo: lo ya usado (gastado, o apartado de más hoy) y los días del periodo, para no ofrecer de golpe lo que sobra. null: sin tope. */
  period: { spentCents: Cents; days: number } | null;
}

export interface DailyBudget extends DailyBudgetInputs {
  /** disponible − ahorro pendiente − fijos pendientes − colchón */
  freeCents: Cents;
  budgetCents: Cents;
  /** Faltante TOTAL (no por día) cuando freeCents < 0. */
  shortfallCents: Cents;
}

/** Un periodo más corto no dice cuánto es un día normal. */
const MIN_PERIOD_DAYS = 7;

/** Lo más que se ofrece en un día: 1.5 veces el promedio del periodo. Lo demás sobra, y se propone ahorrarlo. */
const topCents = (freeCents: Cents, { spentCents, days }: { spentCents: Cents; days: number }): Cents =>
  Math.ceil(((freeCents + spentCents) * 3) / (2 * Math.max(MIN_PERIOD_DAYS, days)));

/** Lo que quedaría sin usar al terminar el periodo aunque se gaste el monto de cada día. */
export const surplusCents = (b: Pick<DailyBudget, 'freeCents' | 'budgetCents' | 'daysToCover'>): Cents =>
  b.freeCents > 0 && b.budgetCents < Math.floor(b.freeCents / b.daysToCover) ? b.freeCents - b.budgetCents * b.daysToCover : 0;

/**
 * (disponible − ahorro pendiente − fijos pendientes − colchón) / días a cubrir.
 * Redondea hacia abajo al céntimo: la suma de los días nunca supera lo disponible.
 */
export const computeDailyBudget = (inputs: DailyBudgetInputs): DailyBudget => {
  const freeCents =
    inputs.availableCents - inputs.pendingSavingsCents - inputs.pendingFixedCents - inputs.cushionCents;
  const days = Math.max(1, inputs.daysToCover);
  if (freeCents < 0) return { ...inputs, daysToCover: days, freeCents, budgetCents: 0, shortfallCents: -freeCents };
  const plain = Math.floor(freeCents / days);
  return { ...inputs, daysToCover: days, freeCents, budgetCents: inputs.period ? Math.min(plain, topCents(freeCents, inputs.period)) : plain, shortfallCents: 0 };
};

/** Cuánto queda hoy. Negativo si se pasó. */
export const remainingToday = (budget: Pick<DailyBudget, 'budgetCents'>, spentTodayCents: Cents): Cents =>
  budget.budgetCents - spentTodayCents;

/** Propuestas cuando no alcanza, en orden de menor impacto. `savingsGapCents`: ahorro que no cupo en lo libre. */
export type Adjustment =
  | { kind: 'REDUCIR_COLCHON'; byCents: Cents }
  | { kind: 'POSPONER_AHORRO'; byCents: Cents }
  | { kind: 'REVISAR_PAGOS_FIJOS'; byCents: Cents };

export const proposeAdjustments = (budget: DailyBudget, savingsGapCents: Cents = 0): Adjustment[] => {
  let missing = budget.shortfallCents;
  if (missing <= 0) return savingsGapCents > 0 ? [{ kind: 'POSPONER_AHORRO', byCents: savingsGapCents }] : [];
  const steps: Adjustment[] = [];
  const take = (kind: Adjustment['kind'], available: Cents) => {
    if (missing <= 0 || available <= 0) return;
    const byCents = Math.min(missing, available);
    steps.push({ kind, byCents });
    missing -= byCents;
  };
  take('REDUCIR_COLCHON', budget.cushionCents);
  take('POSPONER_AHORRO', budget.pendingSavingsCents);
  take('REVISAR_PAGOS_FIJOS', budget.pendingFixedCents);
  return steps;
};
