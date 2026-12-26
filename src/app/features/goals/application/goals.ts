import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { limaToday } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import type { SavingsRepository } from '@/app/features/budget/domain/repositories';
import {
  assertDeadline,
  estimateGoal,
  type Goal,
  type GoalDraft,
  type GoalEstimate,
  type GoalPlan,
  goalPlan,
  goalProgress,
  validateGoal,
} from '@/app/features/goals/domain/goal';
import type { GoalRepository } from '@/app/features/goals/domain/goal-repository';

export interface GoalsDeps {
  clock: Clock;
  uow: UnitOfWork;
  goals: GoalRepository;
  savings: SavingsRepository;
  /** Dinero que se puede apartar ahora. Lo provee el contexto budget. */
  spendable: (userId: number, profile: FinancialProfile) => Promise<Cents>;
}

export interface GoalView extends Goal {
  progress: number;
  estimate: GoalEstimate;
  plan: GoalPlan | null;
}

/**
 * Metas con nombre. Aportar aparta el dinero: deja de estar disponible desde el presupuesto de mañana
 * (el de hoy ya quedó fijo). Las metas no cuentan para la meta de ahorro del mes: no se cuenta dos veces.
 */
export const makeGoals = ({ clock, uow, goals, savings, spendable }: GoalsDeps) => {
  const today = () => limaToday(clock.now());

  const find = async (userId: number, goalId: number): Promise<Goal> => {
    const goal = (await goals.list(userId)).find((g) => g.id === goalId);
    if (!goal) throw new DomainError('NO_ENCONTRADO');
    return goal;
  };

  return {
    async list(userId: number): Promise<GoalView[]> {
      const date = today();
      const [items, entries] = await Promise.all([goals.list(userId), savings.goalEntries(userId)]);
      return items.map((g) => ({ ...g, progress: goalProgress(g), plan: goalPlan(g, date), estimate: estimateGoal(g, entries.filter((e) => e.goalId === g.id), date) }));
    },

    save: (userId: number, id: number | null, draft: GoalDraft): Promise<void> =>
      uow.run(async () => {
        const current = id === null ? null : await find(userId, id);
        const others = (await goals.list(userId)).filter((g) => g.id !== id).map((g) => g.name);
        const valid = validateGoal(draft, others);
        assertDeadline(valid.deadline, current?.deadline ?? null, today());
        if (id === null) await goals.create(userId, valid, today());
        else await goals.update(userId, id, valid);
      }),

    async contribute(userId: number, profile: FinancialProfile, goalId: number, amountCents: Cents): Promise<void> {
      assertAmount(amountCents);
      // En transacción: dos aportes a la vez no pueden gastar el mismo saldo.
      await uow.run(async () => {
        await find(userId, goalId);
        if (amountCents > (await spendable(userId, profile))) throw new DomainError('SALDO_INSUFICIENTE', 'monto');
        await savings.add(userId, today(), amountCents, goalId);
      });
    },

    /** Retirar devuelve el dinero al disponible. */
    async withdraw(userId: number, goalId: number, amountCents: Cents): Promise<void> {
      assertAmount(amountCents);
      await uow.run(async () => {
        const goal = await find(userId, goalId);
        if (amountCents > goal.savedCents) throw new DomainError('SALDO_INSUFICIENTE', 'monto');
        await savings.add(userId, today(), -amountCents, goalId);
      });
    },

    /** Elimina la meta y devuelve lo ahorrado al disponible. Se puede deshacer. */
    async remove(userId: number, goalId: number): Promise<Goal> {
      return uow.run(async () => {
        const goal = await find(userId, goalId);
        if (goal.savedCents > 0) await savings.add(userId, today(), -goal.savedCents, goalId);
        await goals.setArchived(userId, goalId, clock.now());
        return goal;
      });
    },

    undoRemove: (userId: number, goal: Goal) =>
      uow.run(async () => {
        if ((await goals.list(userId)).some((g) => g.id === goal.id)) return; // ya se deshizo
        await goals.setArchived(userId, goal.id, null);
        if (goal.savedCents > 0) await savings.add(userId, today(), goal.savedCents, goal.id);
      }),
  };
};
