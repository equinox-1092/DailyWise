import { DomainError } from '@/app/shared/domain/errors';
import type { CardRepository } from '@/app/features/cards/domain/card-repository';

const isActive = async (cards: CardRepository, userId: number, id: number) => (await cards.list(userId)).some((c) => c.id === id && !c.archived);

/** La tarjeta debe ser del usuario y estar activa. `current`: la que ya tenía el gasto, que se conserva aunque esté eliminada. */
export const assertCard = async (cards: CardRepository, userId: number, id: number | null | undefined, current: number | null = null): Promise<void> => {
  if (id == null || id === current) return;
  if (!(await isActive(cards, userId, id))) throw new DomainError('OPCION_INVALIDA', 'tarjeta');
};

/** La preferida si sigue activa; si no, la primera. null sin tarjetas. */
export const pickCard = async (cards: CardRepository, userId: number, preferred: number | null | undefined): Promise<number | null> => {
  const active = (await cards.list(userId)).filter((c) => !c.archived);
  return (active.find((c) => c.id === preferred) ?? active[0])?.id ?? null;
};
