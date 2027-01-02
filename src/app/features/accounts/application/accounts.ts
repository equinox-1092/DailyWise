import { assertAccount } from '@/app/features/accounts/application/assert-account';
import { type Account, ACCOUNT_KINDS, type AccountKind, accountName, type Transfer } from '@/app/features/accounts/domain/account';
import type { AccountRepository } from '@/app/features/accounts/domain/account-repository';
import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { limaToday, type LocalDate } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, assertNonNegative, type Cents } from '@/app/shared/domain/money';

export interface AccountsDeps {
  clock: Clock;
  uow: UnitOfWork;
  accounts: AccountRepository;
  /** El saldo de toda la app y desde cuándo se cuenta. Lo provee el contexto budget. */
  money: (userId: number) => Promise<{ totalCents: Cents; since: LocalDate; mainName: string | null }>;
  /** Suma al saldo inicial dinero que la app no conocía. No es un ingreso. Dentro de `uow.run`. */
  addToOpening: (userId: number, cents: Cents) => Promise<void>;
  renameMain: (userId: number, name: string) => Promise<void>;
}

export interface AccountView extends Pick<Account, 'name' | 'kind'> {
  /** null: la cuenta principal. */
  id: number | null;
  balanceCents: Cents;
}

export interface AccountDraft {
  name: string;
  kind: AccountKind;
  /** Lo que hay en ella al crearla. */
  cents: Cents;
  /** Ese dinero ya estaba en el saldo: sale de la principal. Si no, se suma al saldo. */
  counted: boolean;
}

const LAST_TRANSFERS = 30;
/** La principal, mientras no le pongan nombre. Se compara para no repetirlo; la pantalla lo traduce. */
export const MAIN_NAME = 'Principal';

/**
 * Las cuentas reparten el saldo, no lo cambian: la principal tiene el total menos lo de las demás. Así la suma cuadra siempre,
 * y todo lo registrado antes de tener cuentas queda en ella.
 */
export const makeAccounts = ({ clock, uow, accounts, money, addToOpening, renameMain }: AccountsDeps) => {
  const today = () => limaToday(clock.now());

  const views = async (userId: number): Promise<AccountView[]> => {
    const { totalCents, since, mainName } = await money(userId);
    const [all, balances] = await Promise.all([accounts.list(userId), accounts.balances(userId, since)]);
    const others = all.filter((a) => !a.archived).map(({ id, name, kind }) => ({ id, name, kind, balanceCents: balances.get(id) ?? 0 }));
    const main = { id: null, name: mainName ?? MAIN_NAME, kind: 'BANCO' as const, balanceCents: totalCents - others.reduce((sum, a) => sum + a.balanceCents, 0) };
    return [main, ...others];
  };

  const move = async (userId: number, fromId: number | null, toId: number | null, amountCents: Cents, requestId?: string): Promise<void> => {
    assertAmount(amountCents);
    if (fromId === toId) throw new DomainError('OPCION_INVALIDA', 'cuenta');
    await assertAccount(accounts, userId, fromId);
    await assertAccount(accounts, userId, toId);
    if (amountCents > (await views(userId)).find((a) => a.id === fromId)!.balanceCents) throw new DomainError('SALDO_INSUFICIENTE', 'monto');
    await accounts.addTransfer(userId, { fromId, toId, amountCents, date: today() }, clock.now(), requestId);
  };

  return {
    /** La principal primero. */
    list: views,
    /** Para nombrar las operaciones viejas: también las eliminadas. */
    async names(userId: number): Promise<Map<number | null, string>> {
      const [{ mainName }, all] = await Promise.all([money(userId), accounts.list(userId)]);
      return new Map<number | null, string>([[null, mainName ?? MAIN_NAME], ...all.map((a) => [a.id, a.name] as const)]);
    },

    create: (userId: number, draft: AccountDraft): Promise<void> =>
      uow.run(async () => {
        assertNonNegative(draft.cents);
        if (!ACCOUNT_KINDS.includes(draft.kind)) throw new DomainError('OPCION_INVALIDA', 'tipo');
        const name = accountName(draft.name, (await views(userId)).map((a) => a.name));
        const id = await accounts.add(userId, name, draft.kind, today());
        if (draft.cents === 0) return;
        if (!draft.counted) await addToOpening(userId, draft.cents);
        await move(userId, null, id, draft.cents);
      }),

    /** Nombre y tipo. De la principal solo cambia el nombre. */
    edit: (userId: number, id: number | null, draft: Pick<AccountDraft, 'name' | 'kind'>): Promise<void> =>
      uow.run(async () => {
        const all = await views(userId);
        if (!all.some((a) => a.id === id)) throw new DomainError('NO_ENCONTRADO');
        if (!ACCOUNT_KINDS.includes(draft.kind)) throw new DomainError('OPCION_INVALIDA', 'tipo');
        const name = accountName(draft.name, all.filter((a) => a.id !== id).map((a) => a.name));
        if (id === null) await renameMain(userId, name);
        else await accounts.update(userId, id, name, draft.kind);
      }),

    /** Su dinero vuelve a la principal. Se puede deshacer. */
    remove: (userId: number, id: number): Promise<void> => uow.run(() => accounts.setArchived(userId, id, true)),
    undoRemove: (userId: number, id: number): Promise<void> => uow.run(() => accounts.setArchived(userId, id, false)),

    transfer: (userId: number, fromId: number | null, toId: number | null, amountCents: Cents, requestId: string): Promise<void> => uow.run(() => move(userId, fromId, toId, amountCents, requestId)),
    transfers: (userId: number): Promise<Transfer[]> => accounts.transfers(userId, LAST_TRANSFERS),
    removeTransfer: (userId: number, id: number): Promise<void> => uow.run(() => accounts.removeTransfer(userId, id)),
  };
};
