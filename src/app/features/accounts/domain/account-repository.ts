import type { LocalDate } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { Account, AccountKind, Transfer } from './account';

export interface AccountRepository {
  /** También las eliminadas: sus movimientos siguen ahí. */
  list(userId: number): Promise<Account[]>;
  add(userId: number, name: string, kind: AccountKind, createdOn: LocalDate): Promise<number>;
  update(userId: number, id: number, name: string, kind: AccountKind): Promise<void>;
  setArchived(userId: number, id: number, archived: boolean): Promise<void>;
  /** Lo que hay en cada cuenta, sin la principal: movimientos desde `from`, pagos, préstamos y transferencias. */
  balances(userId: number, from: LocalDate): Promise<Map<number, Cents>>;
  /** Las más recientes primero. */
  transfers(userId: number, limit: number): Promise<Transfer[]>;
  /** Con un `requestId` ya usado no inserta. */
  addTransfer(userId: number, transfer: Omit<Transfer, 'id'>, createdAt: number, requestId?: string): Promise<void>;
  removeTransfer(userId: number, id: number): Promise<void>;
}
