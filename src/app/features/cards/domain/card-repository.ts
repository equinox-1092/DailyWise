import type { LocalDate } from '@/app/shared/domain/calendar';
import type { Payment } from '@/app/shared/domain/due';
import type { Cents } from '@/app/shared/domain/money';
import type { CardDraft, CardPurchase, CreditCard } from './credit-card';

export interface CardRepository {
  /** También las archivadas: pueden tener cuotas por pagar. */
  list(userId: number): Promise<CreditCard[]>;
  add(userId: number, draft: CardDraft, createdOn: LocalDate): Promise<void>;
  update(userId: number, id: number, draft: CardDraft): Promise<void>;
  setArchived(userId: number, id: number, archived: boolean): Promise<void>;
  /** Gastos hechos con tarjeta con fecha < before. `without`: sin los de ese día, salvo los que pagaron un pago fijo. */
  purchasesBefore(userId: number, before: LocalDate, without?: LocalDate): Promise<CardPurchase[]>;
  /** Pagos con fecha < before, el más reciente primero. */
  paymentsBefore(userId: number, before: LocalDate): Promise<(Payment & { cardId: number })[]>;
  /** El pago que ya se guardó con esa clave. */
  paymentOf(userId: number, requestId: string): Promise<number | null>;
  addPayment(userId: number, cardId: number, date: LocalDate, amountCents: Cents, createdAt: number, requestId?: string, accountId?: number | null): Promise<number>;
  removePayment(userId: number, id: number): Promise<void>;
}
