import type { LocalDate, MonthKey } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { Movement, MovementDraft, MovementType, PaymentMethod } from './movement';

export interface MovementCursor {
  date: LocalDate;
  id: number;
}

export interface MovementPage {
  items: Movement[];
  nextCursor: MovementCursor | null;
}

export interface MovementQuery {
  month: MonthKey;
  type?: MovementType;
  categoryId?: number;
  after?: MovementCursor | null;
  limit: number;
}

export interface CategoryTotal {
  categoryId: number;
  spentCents: Cents;
  /** Parte pagada con pagos fijos (gastos ligados a un vencimiento). */
  fixedCents: Cents;
}

export interface MonthTotals {
  incomeCents: Cents;
  expenseCents: Cents;
  unnecessaryCents: Cents;
  /** Gastos que pagan un pago fijo: no son hábito de gasto, no se comparan semana a semana. */
  fixedCents: Cents;
  byCategory: CategoryTotal[];
}

export interface MovementRepository {
  /** Con un `requestId` ya usado no inserta: devuelve el movimiento que se guardó la primera vez. */
  add(userId: number, draft: MovementDraft, createdAt: number, requestId?: string): Promise<Movement>;
  update(userId: number, id: number, draft: MovementDraft): Promise<void>;
  findById(userId: number, id: number): Promise<Movement | null>;
  /** Borrado lógico: permite deshacer. */
  softDelete(userId: number, id: number, deletedAt: number): Promise<void>;
  /** false si ya no existe (se purgó). */
  restore(userId: number, id: number): Promise<boolean>;
  purgeDeletedBefore(timestamp: number): Promise<void>;
  page(userId: number, query: MovementQuery): Promise<MovementPage>;
  /** Totales entre dos fechas, inclusive. */
  totalsBetween(userId: number, from: LocalDate, to: LocalDate): Promise<MonthTotals>;
  /** Gasto del día a día (sin pagos fijos) por fecha, solo días con gasto. */
  dailySpendBetween(userId: number, from: LocalDate, to: LocalDate): Promise<{ date: LocalDate; cents: Cents }[]>;
  lastExpenseDefaults(userId: number): Promise<{ categoryId: number; paymentMethod: PaymentMethod } | null>;
  hasAny(userId: number): Promise<boolean>;
}
