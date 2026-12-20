import { addDays, limaToday } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import type { LedgerRepository, SavingsRepository } from '@/app/features/budget/domain/repositories';

export const makeSavings = ({ clock, uow, ledger, savings }: { clock: Clock; uow: UnitOfWork; ledger: LedgerRepository; savings: SavingsRepository }) => {
  const today = () => limaToday(clock.now());

  /** Dinero que se puede apartar ahora: saldo real − lo ya apartado. */
  const spendable = async (userId: number, profile: FinancialProfile): Promise<Cents> => {
    const tomorrow = addDays(today(), 1);
    const [net, saved] = await Promise.all([
      ledger.netBetween(userId, profile.openingDate, tomorrow),
      savings.totalBefore(userId, tomorrow),
    ]);
    return profile.openingBalanceCents + net - saved;
  };

  return {
    spendable,

    /** Aparta dinero del mes. Deja de estar disponible y baja el ahorro pendiente: no se cuenta dos veces. */
    async setAside(userId: number, profile: FinancialProfile, amountCents: Cents, requestId?: string): Promise<void> {
      assertAmount(amountCents);
      await uow.run(async () => {
        if (amountCents > (await spendable(userId, profile))) throw new DomainError('SALDO_INSUFICIENTE', 'monto');
        await savings.add(userId, today(), amountCents, null, requestId);
      });
    },

    /** Retira del ahorro general: vuelve a estar disponible. Lo de una meta se retira desde la meta. */
    async withdraw(userId: number, amountCents: Cents): Promise<void> {
      assertAmount(amountCents);
      await uow.run(async () => {
        const saved = await savings.generalTotal(userId);
        if (amountCents > saved) throw new DomainError('SALDO_INSUFICIENTE', 'monto');
        await savings.add(userId, today(), -amountCents, null);
      });
    },
  };
};
