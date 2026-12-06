import type { Cents } from '@/app/shared/domain/money';

import type { TrafficLight } from '@/app/shared/domain/traffic-light';

export type { TrafficLight };

export interface DayStatusInputs {
  budgetCents: Cents;
  shortfallCents: Cents;
  spentTodayCents: Cents;
  monthExpensesCents: Cents;
  monthUnnecessaryCents: Cents;
}

export type StatusReason =
  | 'FALTA_DINERO'
  | 'SUPERO_PRESUPUESTO'
  | 'INNECESARIO_ALTO'
  | 'CERCA_DEL_LIMITE'
  | 'INNECESARIO_MODERADO'
  | 'VAS_BIEN';

export interface DayStatus {
  light: TrafficLight;
  reason: StatusReason;
}

/** Umbrales aprobados: amarillo ≥ 80 %, rojo > 100 %; Innecesario 10 % / 20 % del gasto del mes. */
const WARN_RATIO = 0.8;
const UNNECESSARY_WARN = 0.1;
const UNNECESSARY_CRITICAL = 0.2;

export const dayStatus = (i: DayStatusInputs): DayStatus => {
  const unnecessaryShare = i.monthExpensesCents > 0 ? i.monthUnnecessaryCents / i.monthExpensesCents : 0;

  if (i.shortfallCents > 0) return { light: 'ROJO', reason: 'FALTA_DINERO' };
  if (i.spentTodayCents > i.budgetCents) return { light: 'ROJO', reason: 'SUPERO_PRESUPUESTO' };
  if (unnecessaryShare > UNNECESSARY_CRITICAL) return { light: 'ROJO', reason: 'INNECESARIO_ALTO' };
  if (i.budgetCents > 0 && i.spentTodayCents >= i.budgetCents * WARN_RATIO) {
    return { light: 'AMARILLO', reason: 'CERCA_DEL_LIMITE' };
  }
  if (unnecessaryShare > UNNECESSARY_WARN) return { light: 'AMARILLO', reason: 'INNECESARIO_MODERADO' };
  return { light: 'VERDE', reason: 'VAS_BIEN' };
};

/** Semáforo por categoría contra su presupuesto mensual. Sin presupuesto: verde. */
export const categoryLight = (spentCents: Cents, budgetCents: Cents): TrafficLight => {
  if (budgetCents <= 0) return 'VERDE';
  if (spentCents > budgetCents) return 'ROJO';
  if (spentCents >= budgetCents * WARN_RATIO) return 'AMARILLO';
  return 'VERDE';
};
