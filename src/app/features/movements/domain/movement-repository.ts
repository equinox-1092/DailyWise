import type { LocalDate, MonthKey } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { GeoPoint, Movement, MovementDraft, MovementType, Necessity, PaymentMethod } from './movement';
import type { MovementSearch } from './movement-search';

export interface MovementCursor {
  date: LocalDate;
  id: number;
}

export interface MovementPage {
  items: Movement[];
  nextCursor: MovementCursor | null;
}

export interface MovementQuery {
  /** Sin mes, todo el historial. */
  month?: MonthKey;
  type?: MovementType;
  categoryId?: number;
  search?: MovementSearch;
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

export interface MonthFlow {
  month: MonthKey;
  incomeCents: Cents;
  expenseCents: Cents;
}

export interface LastExpense {
  categoryId: number;
  paymentMethod: PaymentMethod;
  cardId: number | null;
  necessity: Necessity;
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
  /** Ingresos y gastos por mes, solo meses con movimientos. */
  monthlyFlow(userId: number, from: LocalDate, to: LocalDate): Promise<MonthFlow[]>;
  /** Gasto del día a día (sin pagos fijos) por fecha, solo días con gasto. */
  dailySpendBetween(userId: number, from: LocalDate, to: LocalDate): Promise<{ date: LocalDate; cents: Cents }[]>;
  lastExpenseDefaults(userId: number): Promise<{ categoryId: number; paymentMethod: PaymentMethod; cardId: number | null; accountId: number | null } | null>;
  /** El último punto elegido en el mapa. */
  lastPlaceAt(userId: number): Promise<GeoPoint | null>;
  /** Lo elegido en el último gasto de cada lugar. Sin entrada si no hay ninguno. */
  lastExpensesAt(userId: number, places: readonly string[]): Promise<Map<string, LastExpense>>;
  /** El último con el mismo tipo, monto y fecha. */
  findSimilar(userId: number, type: MovementType, amountCents: Cents, date: LocalDate): Promise<Movement | null>;
  hasAny(userId: number): Promise<boolean>;
  /** Fotos en uso en todo el teléfono, también las de movimientos que aún se pueden deshacer. */
  receipts(): Promise<string[]>;
}
