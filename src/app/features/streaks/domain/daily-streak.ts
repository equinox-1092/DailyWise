import { type LocalDate, monthOf } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';

export const PROTECTORS_PER_MONTH = 2;

/** Lo que se sabe de un día ya terminado. */
export interface DayFacts {
  date: LocalDate;
  /** Presupuesto fijado para ese día. null solo si el día no tuvo movimientos. */
  budgetCents: Cents | null;
  /** Gasto que cuenta contra el límite (misma regla que el presupuesto). */
  spentCents: Cents;
  hasMovements: boolean;
  confirmedNoSpend: boolean;
  /** Todo lo de ese día se anotó pasado el día siguiente: no lo rescata, pero un exceso sí cuenta. */
  late?: boolean;
}

export type DayOutcome = 'CUMPLIDO' | 'EXCEDIDO' | 'SIN_REGISTRO';

export interface DayResult {
  date: LocalDate;
  outcome: DayOutcome;
  /** Un protector salvó ese día: la racha sigue, sin sumar. */
  protected: boolean;
  /** Racha al terminar el día. */
  streak: number;
}

export interface StreakRun {
  days: DayResult[];
  streak: number;
  best: number;
  /** Protectores usados en el último mes evaluado. */
  protectorsUsed: number;
}

/** Un día sin movimientos solo cuenta si el usuario dijo que no gastó, ese día o el siguiente. */
export const dayOutcome = (f: DayFacts): DayOutcome => {
  if (!f.hasMovements) return f.confirmedNoSpend ? 'CUMPLIDO' : 'SIN_REGISTRO';
  if (f.budgetCents === null) return 'SIN_REGISTRO';
  if (f.spentCents > f.budgetCents) return 'EXCEDIDO';
  return f.late && !f.confirmedNoSpend ? 'SIN_REGISTRO' : 'CUMPLIDO';
};

/**
 * Evalúa días consecutivos en orden. Un día no cumplido usa un protector si hay racha que salvar
 * y quedan protectores ese mes (se reinician cada mes): la racha se conserva, sin sumar ese día. Si no, vuelve a 0.
 * Se evalúa siempre desde el inicio de un mes, para asignar los protectores en orden de fecha.
 */
export const evaluateDays = (days: readonly DayFacts[], streakBefore: number): StreakRun => {
  let streak = streakBefore;
  let best = streakBefore;
  let used = 0;
  let month = days[0] ? monthOf(days[0].date) : '';
  const results = days.map((f): DayResult => {
    if (monthOf(f.date) !== month) {
      month = monthOf(f.date);
      used = 0;
    }
    const outcome = dayOutcome(f);
    let isProtected = false;
    if (outcome === 'CUMPLIDO') streak += 1;
    else if (streak > 0 && used < PROTECTORS_PER_MONTH) {
      used += 1;
      isProtected = true;
    } else streak = 0;
    best = Math.max(best, streak);
    return { date: f.date, outcome, protected: isProtected, streak };
  });
  return { days: results, streak, best, protectorsUsed: used };
};
