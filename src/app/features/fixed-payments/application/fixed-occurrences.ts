import type { UnitOfWork } from '@/app/shared/application/ports';
import { addMonths, maxDate, minDate, type MonthKey, monthOf } from '@/app/shared/domain/calendar';
import { dueDatesBetween, newOccurrence } from '@/app/features/fixed-payments/domain/fixed-payment';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';

/**
 * Crea (de forma idempotente) los vencimientos de los pagos fijos activos entre dos meses, y también los que faltan desde
 * el último creado: si la app no se abrió en meses, esos pagos se siguen debiendo. No se puede llamar dentro de `uow.run`.
 */
export const ensureOccurrences = async (
  { fixedPayments, uow }: { fixedPayments: FixedPaymentRepository; uow: UnitOfWork },
  userId: number,
  fromMonth: MonthKey,
  untilMonth: MonthKey,
): Promise<void> => {
  const active = (await fixedPayments.list(userId)).filter((p) => p.active);
  if (active.length === 0) return;
  const last = new Map((await fixedPayments.lastDue(userId)).map((o) => [o.fixedPaymentId, monthOf(o.dueDate)]));
  const items = active.flatMap((p) => {
    const known = last.get(p.id);
    // Las claves de mes se comparan igual que las fechas.
    const from = known === undefined ? p.startMonth : minDate(fromMonth, addMonths(known, 1));
    // El anual se junta durante todo el año: su próximo vencimiento debe existir.
    const until = p.frequency === 'ANUAL' ? maxDate(untilMonth, addMonths(fromMonth, 13)) : untilMonth;
    return dueDatesBetween(p, from, until).map((dueDate) => newOccurrence(p, dueDate));
  });
  // Casi nunca falta nada: solo entonces se abre una transacción.
  if (items.length > 0 && (await fixedPayments.anyMissing(items))) await uow.run(() => fixedPayments.ensureOccurrences(userId, items));
};
