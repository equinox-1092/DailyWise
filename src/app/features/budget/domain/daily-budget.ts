import type { LocalDate } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { WindowReason } from './budget-window';

/** Valores al inicio del día (00:00 en Lima). */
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
}

export interface DailyBudget extends DailyBudgetInputs {
  /** disponible − ahorro pendiente − fijos pendientes − colchón */
  freeCents: Cents;
  budgetCents: Cents;
  /** Faltante TOTAL (no por día) cuando freeCents < 0. */
  shortfallCents: Cents;
}

/**
 * (disponible − ahorro pendiente − fijos pendientes − colchón) / días a cubrir.
 * Redondea hacia abajo al céntimo: la suma de los días nunca supera lo disponible.
 */
export const computeDailyBudget = (inputs: DailyBudgetInputs): DailyBudget => {
  const freeCents =
    inputs.availableCents - inputs.pendingSavingsCents - inputs.pendingFixedCents - inputs.cushionCents;
  const days = Math.max(1, inputs.daysToCover);
  if (freeCents < 0) return { ...inputs, daysToCover: days, freeCents, budgetCents: 0, shortfallCents: -freeCents };
  return { ...inputs, daysToCover: days, freeCents, budgetCents: Math.floor(freeCents / days), shortfallCents: 0 };
};

/** Cuánto queda hoy. Negativo si se pasó. */
export const remainingToday = (budget: Pick<DailyBudget, 'budgetCents'>, spentTodayCents: Cents): Cents =>
  budget.budgetCents - spentTodayCents;

/** Propuestas cuando no alcanza, en orden de menor impacto. */
export type Adjustment =
  | { kind: 'REDUCIR_COLCHON'; byCents: Cents }
  | { kind: 'POSPONER_AHORRO'; byCents: Cents }
  | { kind: 'REVISAR_PAGOS_FIJOS'; byCents: Cents };

export const proposeAdjustments = (budget: DailyBudget): Adjustment[] => {
  let missing = budget.shortfallCents;
  if (missing <= 0) return [];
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
