import type { MonthKey } from '@/app/shared/domain/calendar';
import { dueDatesBetween } from '@/app/features/fixed-payments/domain/fixed-payment';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';

/** Crea (de forma idempotente) los vencimientos de los pagos fijos activos entre dos meses. */
export const ensureOccurrences = async (
  fixedPayments: FixedPaymentRepository,
  userId: number,
  fromMonth: MonthKey,
  untilMonth: MonthKey,
): Promise<void> => {
  const active = (await fixedPayments.list(userId)).filter((p) => p.active);
  const items = active.flatMap((p) =>
    dueDatesBetween(p, fromMonth, untilMonth).map((dueDate) => ({ fixedPaymentId: p.id, dueDate, amountCents: p.amountCents })),
  );
  if (items.length) await fixedPayments.ensureOccurrences(userId, items);
};
