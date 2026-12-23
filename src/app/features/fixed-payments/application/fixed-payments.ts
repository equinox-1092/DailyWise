import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { DomainError } from '@/app/shared/domain/errors';
import { assertCategory } from '@/app/features/categories/application/assert-category';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import { addDays, limaToday, monthOf } from '@/app/shared/domain/calendar';
import {
  dueDatesBetween,
  type FixedOccurrence,
  type FixedPayment,
  type FixedPaymentDraft,
  newOccurrence,
  validateFixedPayment,
} from '@/app/features/fixed-payments/domain/fixed-payment';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';

export interface FixedPaymentsDeps {
  clock: Clock;
  uow: UnitOfWork;
  categories: CategoryRepository;
  fixedPayments: FixedPaymentRepository;
}

const MAX_DAYS_AHEAD = 366;

/** Pagos fijos y sus vencimientos. Pagar un vencimiento con un gasto vive en `movements`. */
export const makeFixedPayments = ({ clock, categories, fixedPayments, uow }: FixedPaymentsDeps) => {
  const today = () => limaToday(clock.now());

  return {
    listFixedPayments: (userId: number): Promise<FixedPayment[]> => fixedPayments.list(userId),

    /** Vencimientos hasta 45 días adelante, incluidos todos los vencidos (para poder pagarlos o saldarlos). */
    upcomingOccurrences: (userId: number): Promise<FixedOccurrence[]> =>
      fixedPayments.occurrences(userId, '0000-01-01', addDays(today(), 45)),

    async saveFixedPayment(
      userId: number,
      id: number | null,
      draft: Omit<FixedPaymentDraft, 'startMonth'>,
      alreadyPaidThisMonth = false,
    ): Promise<void> {
      const valid = validateFixedPayment({ ...draft, startMonth: monthOf(today()) });
      if (valid.anchorDate !== null && valid.anchorDate > addDays(today(), MAX_DAYS_AHEAD)) throw new DomainError('FECHA_LEJANA', 'vencimiento');
      if (id === null && valid.endDate !== null && valid.endDate <= today()) throw new DomainError('FECHA_PASADA', 'fin');
      await uow.run(async () => {
        const existing = id === null ? null : (await fixedPayments.list(userId)).find((p) => p.id === id && p.active);
        if (existing === undefined) throw new DomainError('NO_ENCONTRADO');
        await assertCategory(categories, userId, valid.categoryId, existing?.categoryId);
        if (id !== null) {
          await fixedPayments.update(userId, id, valid);
          return;
        }
        const created = await fixedPayments.create(userId, valid);
        if (!alreadyPaidThisMonth) return;
        const [dueDate] = dueDatesBetween(created, created.startMonth, created.startMonth);
        if (!dueDate) return;
        await fixedPayments.ensureOccurrences(userId, [newOccurrence(created, dueDate)]);
        // Otro pago puede vencer el mismo día.
        const occurrence = (await fixedPayments.occurrences(userId, dueDate, dueDate)).find((o) => o.fixedPaymentId === created.id);
        if (occurrence) await fixedPayments.markPaid(userId, occurrence.id, today(), null);
      });
    },

    deactivateFixedPayment: (userId: number, id: number) => uow.run(() => fixedPayments.deactivate(userId, id, today())),

    /** Ya se pagó fuera de la app (o no aplica): deja de reservarse. */
    markOccurrenceSettled: (userId: number, occurrenceId: number) =>
      uow.run(() => fixedPayments.markPaidIfPending(userId, occurrenceId, today(), null)),
  };
};
