import { assertAccount } from '@/app/features/accounts/application/assert-account';
import type { AccountRepository } from '@/app/features/accounts/domain/account-repository';
import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { limaToday, type LocalDate } from '@/app/shared/domain/calendar';
import type { Due } from '@/app/shared/domain/due';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import { type DebtDraft, type DebtView, validateDebt, viewDebt } from '@/app/features/debts/domain/debt';
import type { DebtRepository } from '@/app/features/debts/domain/debt-repository';

/** Las eliminadas se pueden deshacer durante este tiempo; luego se purgan. */
const PURGE_AFTER_MS = 24 * 60 * 60 * 1000;

const FOREVER: LocalDate = '9999-12-31';

/** Prestar no es gastar y recibir un préstamo no es un ingreso: mueven el saldo, no los totales ni el límite del día. */
export const makeDebts = ({ clock, uow, debts, accounts }: { clock: Clock; uow: UnitOfWork; debts: DebtRepository; accounts: AccountRepository }) => {
  const today = () => limaToday(clock.now());

  /** Deudas como estaban al empezar el día `before`. */
  const viewsAt = async (userId: number, before: LocalDate): Promise<DebtView[]> => {
    const [all, payments] = await Promise.all([debts.list(userId), debts.paymentsBefore(userId, before)]);
    return all
      .filter((d) => d.createdOn < before)
      .map((d) => viewDebt(d, payments.filter((p) => p.debtId === d.id).map(({ id, date, amountCents }) => ({ id, date, amountCents }))));
  };
  /** Sin límite de fecha: si el reloj retrocede, lo ya registrado se sigue viendo. */
  const list = (userId: number) => viewsAt(userId, FOREVER);

  const getOwned = async (userId: number, id: number): Promise<DebtView> => {
    const found = (await list(userId)).find((d) => d.id === id);
    if (!found) throw new DomainError('NO_ENCONTRADO');
    return found;
  };

  return {
    list,

    async save(userId: number, id: number | null, draft: DebtDraft, requestId?: string): Promise<void> {
      const valid = validateDebt(draft);
      await uow.run(async () => {
        const current = id === null ? null : await getOwned(userId, id);
        await assertAccount(accounts, userId, valid.accountId, current?.accountId);
        if (id === null || !current) return void (await debts.add(userId, valid, today(), requestId));
        if (valid.amountCents < current.paidCents) throw new DomainError('MONTO_MENOR_PAGADO', 'monto');
        // De quién es la deuda no cambia: sus pagos ya movieron el saldo en ese sentido.
        await debts.update(userId, id, { ...valid, direction: current.direction });
      });
    },

    /** Registra un pago, hecho o recibido según de quién sea la deuda. Devuelve el id para deshacer. */
    async pay(userId: number, id: number, amountCents: Cents, requestId?: string, accountId: number | null = null): Promise<number> {
      assertAmount(amountCents);
      return uow.run(async () => {
        const done = requestId === undefined ? null : await debts.paymentOf(userId, requestId);
        if (done !== null) return done; // el mismo toque otra vez
        if (amountCents > (await getOwned(userId, id)).pendingCents) throw new DomainError('PAGO_MAYOR_DEUDA', 'monto');
        await assertAccount(accounts, userId, accountId);
        return debts.addPayment(userId, id, today(), amountCents, clock.now(), requestId, accountId);
      });
    },
    removePayment: (userId: number, id: number): Promise<void> => uow.run(() => debts.removePayment(userId, id)),

    /** Ya no se va a pagar. El dinero no vuelve al saldo. */
    close: (userId: number, id: number): Promise<void> => uow.run(() => debts.setClosed(userId, id, today())),
    reopen: (userId: number, id: number): Promise<void> => uow.run(() => debts.setClosed(userId, id, null)),

    /** Como si nunca se hubiera registrado: también se deshace lo que movió del saldo. */
    remove: (userId: number, id: number): Promise<void> => uow.run(() => debts.setDeleted(userId, id, clock.now())),
    undoRemove: (userId: number, id: number): Promise<void> => uow.run(() => debts.setDeleted(userId, id, null)),
    purgeDeleted: () => uow.run(() => debts.purgeDeletedBefore(clock.now() - PURGE_AFTER_MS)),

    /** Las que vencen hasta `until`, con lo registrado antes de `before`. */
    async dues(userId: number, until: LocalDate, before: LocalDate): Promise<Due[]> {
      return (await viewsAt(userId, before)).flatMap((d) =>
        d.dueDate !== null && d.dueDate <= until && d.pendingCents > 0 ? [{ kind: d.direction, id: d.id, name: d.person, dueDate: d.dueDate, amountCents: d.pendingCents }] : [],
      );
    },
  };
};
