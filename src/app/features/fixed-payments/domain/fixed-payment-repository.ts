import type { LocalDate } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { FixedOccurrence, FixedPayment, FixedPaymentDraft } from './fixed-payment';

export interface FixedPaymentRepository {
  list(userId: number): Promise<FixedPayment[]>;
  create(userId: number, draft: FixedPaymentDraft): Promise<FixedPayment>;
  update(userId: number, id: number, draft: FixedPaymentDraft): Promise<void>;
  /** Desactiva y borra sus vencimientos futuros sin pagar. */
  deactivate(userId: number, id: number, fromDate: LocalDate): Promise<void>;
  /** Inserta los vencimientos que falten (idempotente). */
  ensureOccurrences(userId: number, items: { fixedPaymentId: number; dueDate: LocalDate; amountCents: Cents }[]): Promise<void>;
  occurrences(userId: number, from: LocalDate, to: LocalDate): Promise<FixedOccurrence[]>;
  /** Vencimientos ≤ until que estaban sin pagar al inicio de `asOf`. */
  pendingTotal(userId: number, until: LocalDate, asOf: LocalDate): Promise<Cents>;
  markPaid(userId: number, occurrenceId: number, paidDate: LocalDate, movementId: number | null): Promise<void>;
  /** Como `markPaid`, pero solo si sigue sin pagar. Devuelve false si ya estaba pagado. */
  markPaidIfPending(userId: number, occurrenceId: number, paidDate: LocalDate, movementId: number | null): Promise<boolean>;
  markUnpaid(userId: number, occurrenceId: number): Promise<void>;
}
