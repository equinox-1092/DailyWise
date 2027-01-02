import type { AccountRepository } from '@/app/features/accounts/domain/account-repository';
import { DomainError } from '@/app/shared/domain/errors';

/** La cuenta debe ser del usuario y estar activa. null: la principal. `current`: la que ya tenía, que se conserva aunque esté eliminada. */
export const assertAccount = async (accounts: AccountRepository, userId: number, id: number | null | undefined, current: number | null = null): Promise<void> => {
  if (id == null || id === current) return;
  if (!(await accounts.list(userId)).some((a) => a.id === id && !a.archived)) throw new DomainError('OPCION_INVALIDA', 'cuenta');
};
