import { addDays, diffDays, isValidLocalDate, type LocalDate, maxDate } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';

export interface Goal {
  id: number;
  name: string;
  targetCents: Cents;
  createdOn: LocalDate;
  /** Suma de aportes menos retiros. Ese dinero ya no está disponible para gastar. */
  savedCents: Cents;
  /** Para cuándo la quiere. null: sin fecha. */
  deadline: LocalDate | null;
}

export interface GoalDraft {
  name: string;
  targetCents: Cents;
  deadline?: LocalDate | null;
}

export interface Contribution {
  date: LocalDate;
  amountCents: Cents;
}

const MAX_NAME = 40;

export const validateGoal = (draft: GoalDraft, otherNames: readonly string[]): GoalDraft => {
  const name = draft.name.trim();
  if (!name) throw new DomainError('NOMBRE_REQUERIDO', 'nombre');
  if (name.length > MAX_NAME) throw new DomainError('TEXTO_MUY_LARGO', 'nombre');
  if (otherNames.some((n) => n.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'))) {
    throw new DomainError('NOMBRE_DUPLICADO', 'nombre');
  }
  assertAmount(draft.targetCents);
  return { name, targetCents: draft.targetCents, deadline: draft.deadline };
};

/** Una fecha nueva debe ser futura. La que ya tenía la meta se acepta aunque haya pasado, para poder editar lo demás. */
export const assertDeadline = (deadline: LocalDate | null | undefined, current: LocalDate | null, today: LocalDate): void => {
  if (deadline == null || deadline === current) return;
  if (!isValidLocalDate(deadline)) throw new DomainError('FECHA_INVALIDA', 'fecha');
  if (deadline <= today) throw new DomainError('FECHA_PASADA', 'fecha');
};

export type GoalPlan = { kind: 'VENCIDA' } | { kind: 'POR_SEMANA'; cents: Cents };

/** Cuánto apartar por semana para llegar a la fecha límite. null si no tiene fecha o ya se logró. */
export const goalPlan = (goal: Pick<Goal, 'savedCents' | 'targetCents' | 'deadline'>, today: LocalDate): GoalPlan | null => {
  const left = goal.targetCents - goal.savedCents;
  if (goal.deadline === null || left <= 0) return null;
  if (goal.deadline < today) return { kind: 'VENCIDA' };
  // Semanas completas y monto hacia arriba: al revés, llegaría corto a la fecha.
  const weeks = Math.max(1, Math.floor(diffDays(today, goal.deadline) / 7));
  return { kind: 'POR_SEMANA', cents: Math.ceil(left / weeks) };
};

export const goalProgress = (g: Pick<Goal, 'savedCents' | 'targetCents'>): number =>
  Math.min(1, Math.max(0, g.savedCents / g.targetCents));

export type GoalEstimate = { kind: 'LOGRADA' } | { kind: 'SIN_RITMO' } | { kind: 'MUY_LEJOS' } | { kind: 'FECHA'; date: LocalDate };

/** La meta que va arriba: la que eligió la persona o, si no eligió o ya no está, la primera por cumplir. */
export const mainGoal = <T extends { id: number; estimate: GoalEstimate }>(goals: readonly T[], chosenId: number | undefined): T | undefined =>
  goals.find((g) => g.id === chosenId) ?? goals.find((g) => g.estimate.kind !== 'LOGRADA') ?? goals[0];

/** Ritmo medido sobre los últimos 90 días de aportes, y nunca sobre menos de 30 (un solo aporte no es un ritmo). */
const PACE_WINDOW_DAYS = 90;
const MIN_PACE_DAYS = 30;
/** Más allá de 100 años la fecha no dice nada, y con céntimos hacia una meta enorme ni siquiera existe. */
const MAX_ESTIMATE_DAYS = 36_500;

/** Fecha estimada si se sigue aportando al ritmo reciente. */
export const estimateGoal = (
  goal: Pick<Goal, 'savedCents' | 'targetCents'>,
  contributions: readonly Contribution[],
  today: LocalDate,
): GoalEstimate => {
  if (goal.savedCents >= goal.targetCents) return { kind: 'LOGRADA' };
  const first = contributions.reduce<LocalDate | null>((min, c) => (min === null || c.date < min ? c.date : min), null);
  if (first === null) return { kind: 'SIN_RITMO' };
  const from = maxDate(first, addDays(today, -(PACE_WINDOW_DAYS - 1)));
  const days = Math.max(MIN_PACE_DAYS, diffDays(from, today) + 1);
  const net = contributions.filter((c) => c.date >= from && c.date <= today).reduce((sum, c) => sum + c.amountCents, 0);
  if (net <= 0) return { kind: 'SIN_RITMO' };
  const daysNeeded = Math.ceil(((goal.targetCents - goal.savedCents) * days) / net);
  if (daysNeeded > MAX_ESTIMATE_DAYS) return { kind: 'MUY_LEJOS' };
  return { kind: 'FECHA', date: addDays(today, daysNeeded) };
};
