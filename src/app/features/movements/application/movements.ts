import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { endOfMonth, limaToday, startOfMonth } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import { assertCategory } from '@/app/features/categories/application/assert-category';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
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
  categories: CategoryRepository;
  fixedPayments: FixedPaymentRepository;
}

export const makeMovements = ({ clock, movements, categories, fixedPayments, uow }: MovementsDeps) => {
  const today = () => limaToday(clock.now());

  const getOwned = async (userId: number, id: number): Promise<Movement> => {
    const found = await movements.findById(userId, id);
    if (!found) throw new DomainError('NO_ENCONTRADO');
    return found;
  };

  /** `requestId` identifica el intento: repetirlo devuelve el mismo movimiento. */
  const add = async (userId: number, draft: MovementDraft, requestId?: string): Promise<Movement> => {
    const valid = validateMovement(draft, today());
    await assertCategory(categories, userId, valid.categoryId);
    return uow.run(async () => {
      const created = await movements.add(userId, valid, clock.now(), requestId);
      if (valid.fixedOccurrenceId !== null && !(await fixedPayments.markPaidIfPending(userId, valid.fixedOccurrenceId, valid.date, created.id))) {
        throw new DomainError('NO_ENCONTRADO');
      }
      return created;
    });
  };

  return {
    /** Valores por defecto para registrar en pocos toques: hoy y lo último usado. */
    async defaults(userId: number): Promise<MovementDefaults> {
      const last = await movements.lastExpenseDefaults(userId);
      return { date: today(), categoryId: last?.categoryId ?? null, paymentMethod: last?.paymentMethod ?? 'EFECTIVO' };
    },

    add,

    /** Lo registra otra vez con fecha de hoy. Un pago fijo no se repite: se paga desde su vencimiento. */
    async repeat(userId: number, id: number, requestId: string): Promise<Movement> {
      const { id: _id, userId: _user, createdAt: _at, ...draft } = await getOwned(userId, id);
      if (draft.fixedOccurrenceId !== null) throw new DomainError('OPCION_INVALIDA');
      return add(userId, { ...draft, date: today() }, requestId);
    },

    async update(userId: number, id: number, draft: MovementDraft): Promise<void> {
      // Se lee dentro de la transacción: pudo eliminarse en otra pantalla.
      await uow.run(async () => {
        const existing = await getOwned(userId, id);
        // Como ingreso, el vencimiento seguiría pagado y además sumaría dinero.
        if (existing.fixedOccurrenceId !== null && draft.type !== 'GASTO') throw new DomainError('PAGO_FIJO_ES_GASTO', 'tipo');
        // El enlace con un pago fijo no se edita desde el formulario.
        const valid = validateMovement({ ...draft, fixedOccurrenceId: existing.fixedOccurrenceId }, today());
        await assertCategory(categories, userId, valid.categoryId, existing.categoryId);
        await movements.update(userId, id, valid);
        if (valid.fixedOccurrenceId !== null) {
          await fixedPayments.markPaid(userId, valid.fixedOccurrenceId, valid.date, id);
        }
      });
    },

    /** Borrado lógico; devuelve el movimiento para poder deshacer. */
    remove: (userId: number, id: number): Promise<Movement> =>
      uow.run(async () => {
        const existing = await getOwned(userId, id);
        await movements.softDelete(userId, id, clock.now());
        if (existing.fixedOccurrenceId !== null) await fixedPayments.markUnpaid(userId, existing.fixedOccurrenceId);
        return existing;
      }),

    async undoRemove(userId: number, movement: Movement): Promise<void> {
      await uow.run(async () => {
        if (!(await movements.restore(userId, movement.id))) throw new DomainError('NO_ENCONTRADO');
        // Si entretanto se pagó otra vez, restaurarlo lo dejaría pagado dos veces. El error deshace la restauración.
        if (movement.fixedOccurrenceId !== null && !(await fixedPayments.markPaidIfPending(userId, movement.fixedOccurrenceId, movement.date, movement.id))) {
          throw new DomainError('PAGO_FIJO_CAMBIO');
        }
      });
    },

    purgeDeleted: () => uow.run(() => movements.purgeDeletedBefore(clock.now() - PURGE_AFTER_MS)),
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
        const stored = (await fixedPayments.list(userId)).find((p) => p.id === occurrence.fixedPaymentId);
        await assertCategory(categories, userId, payment.categoryId, stored?.categoryId);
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
