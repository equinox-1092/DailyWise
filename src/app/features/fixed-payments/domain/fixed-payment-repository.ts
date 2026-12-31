import type { LocalDate } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { FixedFrequency, FixedOccurrence, FixedPayment, FixedPaymentDraft, NewOccurrence } from './fixed-payment';

export interface FixedPaymentRepository {
  list(userId: number): Promise<FixedPayment[]>;
  create(userId: number, draft: FixedPaymentDraft): Promise<FixedPayment>;
  update(userId: number, id: number, draft: FixedPaymentDraft): Promise<void>;
  /** Desactiva y borra sus vencimientos futuros sin pagar. */
  deactivate(userId: number, id: number, fromDate: LocalDate): Promise<void>;
  /** Último vencimiento creado de cada pago. */
  lastDue(userId: number): Promise<{ fixedPaymentId: number; dueDate: LocalDate }[]>;
  /** true si alguno de `items` aún no existe. */
  anyMissing(items: NewOccurrence[]): Promise<boolean>;
  /** Inserta los vencimientos que falten (idempotente). */
  ensureOccurrences(userId: number, items: NewOccurrence[]): Promise<void>;
  occurrences(userId: number, from: LocalDate, to: LocalDate): Promise<FixedOccurrence[]>;
  /** Vencimientos ≤ until que estaban sin pagar al inicio de `asOf`. */
  pendingTotal(userId: number, until: LocalDate, asOf: LocalDate): Promise<Cents>;
  /** Los que vencen en (after, until] y estaban sin pagar al inicio de `asOf`. */
  pendingAfter(userId: number, after: LocalDate, until: LocalDate, asOf: LocalDate): Promise<{ dueDate: LocalDate; amountCents: Cents; frequency: FixedFrequency }[]>;
  markPaid(userId: number, occurrenceId: number, paidDate: LocalDate, movementId: number | null): Promise<void>;
  /** Como `markPaid`, pero solo si sigue sin pagar. Devuelve false si ya estaba pagado. */
  markPaidIfPending(userId: number, occurrenceId: number, paidDate: LocalDate, movementId: number | null): Promise<boolean>;
  markUnpaid(userId: number, occurrenceId: number): Promise<void>;
}
