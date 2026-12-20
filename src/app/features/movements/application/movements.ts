import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { endOfMonth, limaToday, startOfMonth } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import type { FixedOccurrence, FixedPayment } from '@/app/features/fixed-payments/domain/fixed-payment';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';
import { type Movement, type MovementDraft, type PaymentMethod, validateMovement } from '@/app/features/movements/domain/movement';
import type { MovementQuery, MovementRepository } from '@/app/features/movements/domain/movement-repository';

/** Las filas borradas se pueden deshacer durante este tiempo; luego se purgan. */
const PURGE_AFTER_MS = 24 * 60 * 60 * 1000;

export interface MovementDefaults {
  date: string;
  categoryId: number | null;
  paymentMethod: PaymentMethod;
}

export interface MovementsDeps {
  clock: Clock;
  uow: UnitOfWork;
  movements: MovementRepository;
  fixedPayments: FixedPaymentRepository;
}

export const makeMovements = ({ clock, movements, fixedPayments, uow }: MovementsDeps) => {
  const today = () => limaToday(clock.now());

  const getOwned = async (userId: number, id: number): Promise<Movement> => {
    const found = await movements.findById(userId, id);
    if (!found) throw new DomainError('NO_ENCONTRADO');
    return found;
  };

  return {
    /** Valores por defecto para registrar en pocos toques: hoy y lo último usado. */
    async defaults(userId: number): Promise<MovementDefaults> {
      const last = await movements.lastExpenseDefaults(userId);
      return { date: today(), categoryId: last?.categoryId ?? null, paymentMethod: last?.paymentMethod ?? 'EFECTIVO' };
    },

    /** `requestId` identifica el intento: repetirlo devuelve el mismo movimiento. */
    async add(userId: number, draft: MovementDraft, requestId?: string): Promise<Movement> {
      const valid = validateMovement(draft, today());
      return uow.run(async () => {
        const created = await movements.add(userId, valid, clock.now(), requestId);
        if (valid.fixedOccurrenceId !== null) {
          await fixedPayments.markPaid(userId, valid.fixedOccurrenceId, valid.date, created.id);
        }
        return created;
      });
    },

    async update(userId: number, id: number, draft: MovementDraft): Promise<void> {
      const existing = await getOwned(userId, id);
      // El enlace con un pago fijo no se edita desde el formulario.
      const valid = validateMovement({ ...draft, fixedOccurrenceId: existing.fixedOccurrenceId }, today());
      await uow.run(async () => {
        await movements.update(userId, id, valid);
        if (valid.fixedOccurrenceId !== null) {
          await fixedPayments.markPaid(userId, valid.fixedOccurrenceId, valid.date, id);
        }
      });
    },

    /** Borrado lógico; devuelve el movimiento para poder deshacer. */
    async remove(userId: number, id: number): Promise<Movement> {
      const existing = await getOwned(userId, id);
      await uow.run(async () => {
        await movements.softDelete(userId, id, clock.now());
        if (existing.fixedOccurrenceId !== null) await fixedPayments.markUnpaid(userId, existing.fixedOccurrenceId);
      });
      return existing;
    },

    async undoRemove(userId: number, movement: Movement): Promise<void> {
      await uow.run(async () => {
        await movements.restore(userId, movement.id);
        if (movement.fixedOccurrenceId !== null) {
          await fixedPayments.markPaid(userId, movement.fixedOccurrenceId, movement.date, movement.id);
        }
      });
    },

    purgeDeleted: () => movements.purgeDeletedBefore(clock.now() - PURGE_AFTER_MS),
    get: getOwned,
    page: (userId: number, query: MovementQuery) => movements.page(userId, query),
    monthTotals: (userId: number, month: string) => movements.totalsBetween(userId, startOfMonth(month), endOfMonth(month)),
    hasAny: (userId: number) => movements.hasAny(userId),

    /** Paga un vencimiento: crea el gasto enlazado. Solo el exceso sobre lo reservado cuenta en el día. */
    async payOccurrence(
      userId: number,
      occurrence: FixedOccurrence,
      payment: Pick<FixedPayment, 'categoryId' | 'name'>,
      amountCents: Cents,
      paymentMethod: PaymentMethod,
    ): Promise<Movement> {
      assertAmount(amountCents);
      if (occurrence.paidDate) throw new DomainError('NO_ENCONTRADO');
      const date = today();
      return uow.run(async () => {
        const movement = await movements.add(
          userId,
          {
            type: 'GASTO',
            amountCents,
            date,
            categoryId: payment.categoryId,
            description: payment.name,
            paymentMethod,
            necessity: 'NECESARIO',
            notes: '',
            fixedOccurrenceId: occurrence.id,
          },
          clock.now(),
        );
        // `occurrence` viene de la pantalla y puede estar desactualizado: manda la base. El error deshace el gasto.
        if (!(await fixedPayments.markPaidIfPending(userId, occurrence.id, date, movement.id))) throw new DomainError('NO_ENCONTRADO');
        return movement;
      });
    },
  };
};

export type MovementUseCases = ReturnType<typeof makeMovements>;
