import { assertAccount } from '@/app/features/accounts/application/assert-account';
import type { AccountRepository } from '@/app/features/accounts/domain/account-repository';
import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { addDays, limaToday, type LocalDate } from '@/app/shared/domain/calendar';
import type { Due, Payment } from '@/app/shared/domain/due';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import type { CardRepository } from '@/app/features/cards/domain/card-repository';
import { type CardDraft, type CardDue, cardDues, closingFor, type CreditCard, dueAfter, validateCard } from '@/app/features/cards/domain/credit-card';

export interface CardView extends CreditCard {
  /** Todo lo que falta pagar, también las cuotas que vienen. */
  debtCents: Cents;
  /** Lo pagado de más, por ejemplo al eliminar una compra ya pagada. Cubre las próximas compras. */
  creditCents: Cents;
  /** Lo primero que toca pagar. null si no debe nada. */
  next: CardDue | null;
  closesOn: LocalDate;
  /** Cuándo se pagaría lo comprado después de ese cierre. */
  laterDue: LocalDate;
  /** Solo las fechas con algo por pagar. */
  dues: CardDue[];
  payments: Payment[];
}

const FOREVER: LocalDate = '9999-12-31';

export const makeCards = ({ clock, uow, cards, accounts }: { clock: Clock; uow: UnitOfWork; cards: CardRepository; accounts: AccountRepository }) => {
  const today = () => limaToday(clock.now());

  /** Tarjetas como estaban al empezar el día `before`. */
  const viewsAt = async (userId: number, before: LocalDate, without?: LocalDate): Promise<CardView[]> => {
    const [all, purchases, payments] = await Promise.all([cards.list(userId), cards.purchasesBefore(userId, before, without), cards.paymentsBefore(userId, before)]);
    return all
      .filter((c) => c.createdOn < before)
      .map((card) => {
        const closesOn = closingFor(card, today());
        const own = payments.filter((p) => p.cardId === card.id);
        const paid = own.reduce((sum, p) => sum + p.amountCents, 0);
        const all = cardDues(card, purchases.filter((p) => p.cardId === card.id), paid);
        const dues = all.filter((d) => d.pendingCents > 0);
        return {
          ...card,
          dues,
          debtCents: dues.reduce((sum, d) => sum + d.pendingCents, 0),
          creditCents: Math.max(0, paid - all.reduce((sum, d) => sum + d.amountCents, 0)),
          next: dues[0] ?? null,
          closesOn,
          laterDue: dueAfter(card, closingFor(card, addDays(closesOn, 1))),
          payments: own.map(({ id, date, amountCents }) => ({ id, date, amountCents })),
        };
      });
  };
  /** Sin límite de fecha: si el reloj retrocede, lo ya registrado se sigue viendo. */
  const views = (userId: number) => viewsAt(userId, FOREVER);

  const getOwned = async (userId: number, id: number): Promise<CardView> => {
    const found = (await views(userId)).find((c) => c.id === id);
    if (!found) throw new DomainError('NO_ENCONTRADO');
    return found;
  };

  return {
    /** Las que se pueden usar para pagar. */
    active: async (userId: number): Promise<CreditCard[]> => (await cards.list(userId)).filter((c) => !c.archived),
    /** Las activas, y las eliminadas que volvieron a deber (se deshizo el borrado de un gasto). */
    list: async (userId: number) => (await views(userId)).filter((c) => !c.archived || c.debtCents > 0),

    async save(userId: number, id: number | null, draft: CardDraft): Promise<void> {
      const valid = validateCard(draft);
      await uow.run(async () => {
        const others = (await cards.list(userId)).filter((c) => !c.archived && c.id !== id);
        if (others.some((c) => c.name.toLocaleLowerCase('es-PE') === valid.name.toLocaleLowerCase('es-PE'))) throw new DomainError('NOMBRE_DUPLICADO', 'nombre');
        if (id === null) return cards.add(userId, valid, today());
        await getOwned(userId, id);
        await cards.update(userId, id, valid);
      });
    },

    /** Con deuda no se elimina: dejaría de reservarse un dinero que sí se debe. */
    remove: (userId: number, id: number): Promise<void> =>
      uow.run(async () => {
        if ((await getOwned(userId, id)).debtCents > 0) throw new DomainError('TARJETA_CON_DEUDA');
        await cards.setArchived(userId, id, true);
      }),
    undoRemove: (userId: number, id: number): Promise<void> => uow.run(() => cards.setArchived(userId, id, false)),

    /** Paga la tarjeta: aquí baja el saldo. No es un gasto nuevo, los gastos ya se registraron. Devuelve el id para deshacer. */
    async pay(userId: number, id: number, amountCents: Cents, requestId?: string, accountId: number | null = null): Promise<number> {
      assertAmount(amountCents);
      return uow.run(async () => {
        const done = requestId === undefined ? null : await cards.paymentOf(userId, requestId);
        if (done !== null) return done; // el mismo toque otra vez
        if (amountCents > (await getOwned(userId, id)).debtCents) throw new DomainError('PAGO_MAYOR_DEUDA', 'monto');
        await assertAccount(accounts, userId, accountId);
        return cards.addPayment(userId, id, today(), amountCents, clock.now(), requestId, accountId);
      });
    },
    removePayment: (userId: number, id: number): Promise<void> => uow.run(() => cards.removePayment(userId, id)),

    /** Lo que vence hasta `until`, con lo registrado antes de `before`. `without`: sin lo comprado ese día. */
    async dues(userId: number, until: LocalDate, before: LocalDate, without?: LocalDate): Promise<Due[]> {
      return (await viewsAt(userId, before, without)).flatMap((c) =>
        c.dues.filter((d) => d.dueDate <= until).map((d): Due => ({ kind: 'TARJETA', id: c.id, name: c.name, dueDate: d.dueDate, amountCents: d.pendingCents })),
      );
    },
  };
};
