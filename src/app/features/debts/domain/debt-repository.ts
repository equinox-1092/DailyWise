import type { LocalDate } from '@/app/shared/domain/calendar';
import type { Payment } from '@/app/shared/domain/due';
import type { Cents } from '@/app/shared/domain/money';
import type { Debt, DebtDraft } from './debt';

export interface DebtRepository {
  /** La más reciente primero. */
  list(userId: number): Promise<Debt[]>;
  /** Con un `requestId` ya usado no inserta. */
  add(userId: number, draft: DebtDraft, createdOn: LocalDate, requestId?: string): Promise<number>;
  update(userId: number, id: number, draft: DebtDraft): Promise<void>;
  setClosed(userId: number, id: number, closedOn: LocalDate | null): Promise<void>;
  /** Borrado lógico: permite deshacer. */
  setDeleted(userId: number, id: number, deletedAt: number | null): Promise<void>;
  purgeDeletedBefore(timestamp: number): Promise<void>;
  /** Pagos con fecha < before, el más reciente primero. */
  paymentsBefore(userId: number, before: LocalDate): Promise<(Payment & { debtId: number })[]>;
  /** El pago que ya se guardó con esa clave. */
  paymentOf(userId: number, requestId: string): Promise<number | null>;
  addPayment(userId: number, debtId: number, date: LocalDate, amountCents: Cents, createdAt: number, requestId?: string, accountId?: number | null): Promise<number>;
  removePayment(userId: number, id: number): Promise<void>;
}
