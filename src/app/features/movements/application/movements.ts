import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { endOfMonth, limaToday, startOfMonth } from '@/app/shared/domain/calendar';
import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, type Cents } from '@/app/shared/domain/money';
import { assertAccount } from '@/app/features/accounts/application/assert-account';
import type { AccountRepository } from '@/app/features/accounts/domain/account-repository';
import { assertCategory } from '@/app/features/categories/application/assert-category';
import { assertCard, pickCard } from '@/app/features/cards/application/pick-card';
import type { CardRepository } from '@/app/features/cards/domain/card-repository';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import type { FixedOccurrence, FixedPayment } from '@/app/features/fixed-payments/domain/fixed-payment';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';
import { type Movement, type MovementDraft, type PaymentMethod, validateMovement } from '@/app/features/movements/domain/movement';
import type { MovementQuery, MovementRepository } from '@/app/features/movements/domain/movement-repository';
import type { ReceiptStore } from './ports';

/** Las filas borradas se pueden deshacer durante este tiempo; luego se purgan. */
const PURGE_AFTER_MS = 24 * 60 * 60 * 1000;
/** Una foto recién tomada aún no está en ningún movimiento: se guarda junto con el gasto. */
const RECEIPT_GRACE_MS = 60 * 60 * 1000;

export interface MovementDefaults {
  date: string;
  categoryId: number | null;
  paymentMethod: PaymentMethod;
  cardId: number | null;
  accountId: number | null;
}

export interface MovementsDeps {
  clock: Clock;
  uow: UnitOfWork;
  movements: MovementRepository;
  categories: CategoryRepository;
  fixedPayments: FixedPaymentRepository;
  cards: CardRepository;
  receipts: ReceiptStore;
  accounts: AccountRepository;
  /** Aparta el ahorro de un ingreso ya guardado. Lo provee el contexto budget. */
  saveFrom: (userId: number, income: Movement) => Promise<unknown>;
  /** El ingreso se borró o cambió: lo que se apartó de él vuelve. Dentro de `uow.run`. */
  giveBack: (userId: number, incomeId: number) => Promise<void>;
}

export const makeMovements = ({ clock, movements, categories, fixedPayments, cards, receipts, accounts, saveFrom, giveBack, uow }: MovementsDeps) => {
  const today = () => limaToday(clock.now());

  const getOwned = async (userId: number, id: number): Promise<Movement> => {
    const found = await movements.findById(userId, id);
    if (!found) throw new DomainError('NO_ENCONTRADO');
    return found;
  };

  /** El ingreso ya quedó guardado: si esto falla, lo suyo sigue reservado y se aparta al abrir la app. */
  const savingsOf = async (userId: number, m: Movement) => void (m.type === 'INGRESO' && (await saveFrom(userId, m).catch(() => undefined)));

  /**
   * `requestId` identifica el intento: repetirlo devuelve el mismo movimiento. `knownAt`: cuándo lo supo la app, si fue antes
   * de guardarlo (un pago detectado): con esa hora se decide si se anotó a tiempo para la racha.
   */
  const add = async (userId: number, draft: MovementDraft, requestId?: string, knownAt = Infinity): Promise<Movement> => {
    const valid = validateMovement(draft, today());
    const created = await uow.run(async () => {
      // Dentro de la transacción: la categoría o la tarjeta se pudo eliminar en otra pantalla.
      await assertCategory(categories, userId, valid.categoryId);
      await assertCard(cards, userId, valid.cardId);
      await assertAccount(accounts, userId, valid.accountId);
      const saved = await movements.add(userId, valid, Math.min(clock.now(), knownAt), requestId);
      if (valid.fixedOccurrenceId !== null && !(await fixedPayments.markPaidIfPending(userId, valid.fixedOccurrenceId, valid.date, saved.id))) {
        throw new DomainError('NO_ENCONTRADO');
      }
      return saved;
    });
    await savingsOf(userId, created);
    return created;
  };

  /** Tarjeta para un gasto con ese método: la preferida, o la primera. null si no es crédito o no hay tarjetas. */
  const cardFor = async (userId: number, method: PaymentMethod, preferred?: number | null) => (method === 'CREDITO' ? pickCard(cards, userId, preferred) : null);

  /** Esa cuenta si sigue activa; si no, la principal. */
  const activeAccount = async (userId: number, id: number | null | undefined) => ((await accounts.list(userId)).some((a) => a.id === id && !a.archived) ? id! : null);

  /** Borra las fotos que ya no usa ningún movimiento. Es limpieza: si falla, se repite al abrir la app. */
  const sweepReceipts = async (minAgeMs = RECEIPT_GRACE_MS): Promise<void> => {
    try {
      receipts.keepOnly(new Set(await movements.receipts()), minAgeMs);
    } catch {
      // Se reintenta la próxima vez.
    }
  };

  return {
    cardFor,
    sweepReceipts,

    /** Valores por defecto para registrar en pocos toques: hoy y lo último usado. */
    /** Dónde abrir el mapa: cerca de lo último que se marcó. */
    lastPlaceAt: (userId: number) => movements.lastPlaceAt(userId),

    async defaults(userId: number): Promise<MovementDefaults> {
      const last = await movements.lastExpenseDefaults(userId);
      const paymentMethod = last?.paymentMethod ?? 'EFECTIVO';
      return { date: today(), categoryId: last?.categoryId ?? null, paymentMethod, cardId: await cardFor(userId, paymentMethod, last?.cardId), accountId: await activeAccount(userId, last?.accountId) };
    },

    add,

    /** Lo registra otra vez con fecha de hoy, sin la foto: es de otra compra. Un pago fijo no se repite: se paga desde su vencimiento. */
    async repeat(userId: number, id: number, requestId: string): Promise<Movement> {
      const { id: _id, userId: _user, createdAt: _at, ...draft } = await getOwned(userId, id);
      if (draft.fixedOccurrenceId !== null) throw new DomainError('OPCION_INVALIDA');
      return add(userId, { ...draft, date: today(), cardId: await cardFor(userId, draft.paymentMethod, draft.cardId), accountId: await activeAccount(userId, draft.accountId), receipt: null, isSalary: null }, requestId);
    },

    async update(userId: number, id: number, draft: MovementDraft): Promise<void> {
      // Se lee dentro de la transacción: pudo eliminarse en otra pantalla.
      const income = await uow.run(async () => {
        const existing = await getOwned(userId, id);
        // Como ingreso, el vencimiento seguiría pagado y además sumaría dinero.
        if (existing.fixedOccurrenceId !== null && draft.type !== 'GASTO') throw new DomainError('PAGO_FIJO_ES_GASTO', 'tipo');
        // El enlace con un pago fijo no se edita desde el formulario.
        const valid = validateMovement({ ...draft, fixedOccurrenceId: existing.fixedOccurrenceId }, today());
        await assertCategory(categories, userId, valid.categoryId, existing.categoryId);
        await assertCard(cards, userId, valid.cardId, existing.cardId);
        await assertAccount(accounts, userId, valid.accountId, existing.accountId);
        const moves = (['type', 'amountCents', 'date', 'isSalary', 'accountId'] as const).some((k) => existing[k] !== valid[k]);
        if (moves && existing.type === 'INGRESO') await giveBack(userId, id);
        await movements.update(userId, id, valid);
        if (valid.fixedOccurrenceId !== null) {
          await fixedPayments.markPaid(userId, valid.fixedOccurrenceId, valid.date, id);
        }
        return moves ? getOwned(userId, id) : null;
      });
      if (income) await savingsOf(userId, income);
    },

    /** Borrado lógico; devuelve el movimiento para poder deshacer. */
    remove: (userId: number, id: number): Promise<Movement> =>
      uow.run(async () => {
        const existing = await getOwned(userId, id);
        if (existing.type === 'INGRESO') await giveBack(userId, id);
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
      await savingsOf(userId, movement);
    },

    async purgeDeleted(): Promise<void> {
      await uow.run(() => movements.purgeDeletedBefore(clock.now() - PURGE_AFTER_MS));
      await sweepReceipts();
    },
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
      cardId: number | null = null,
      accountId: number | null = null,
    ): Promise<Movement> {
      assertAmount(amountCents);
      if (occurrence.paidDate) throw new DomainError('NO_ENCONTRADO');
      const date = today();
      return uow.run(async () => {
        const stored = (await fixedPayments.list(userId)).find((p) => p.id === occurrence.fixedPaymentId);
        await assertCategory(categories, userId, payment.categoryId, stored?.categoryId);
        await assertCard(cards, userId, cardId);
        await assertAccount(accounts, userId, accountId);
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
            cardId: paymentMethod === 'CREDITO' ? cardId : null,
            accountId: paymentMethod === 'CREDITO' && cardId !== null ? null : accountId,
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
