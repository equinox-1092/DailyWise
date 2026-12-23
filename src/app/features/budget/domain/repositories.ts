import type { LocalDate, MonthKey } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { DailyBudget } from './daily-budget';
import type { FinancialProfile } from './financial-profile';

export interface ProfileState {
  profile: FinancialProfile | null;
  tutorialSeen: boolean;
}

export interface ProfileRepository {
  get(userId: number): Promise<ProfileState>;
  save(userId: number, profile: FinancialProfile): Promise<void>;
  markTutorialSeen(userId: number, seen: boolean): Promise<void>;
}

/** Consultas agregadas para el presupuesto. Todas calculadas con SQL. */
export interface LedgerRepository {
  /**
   * Cuánto cambió el saldo con fecha en [from, before): ingresos − gastos − pagos de tarjeta ± préstamos.
   * Un gasto con tarjeta no lo mueve: lo mueve el pago de la tarjeta.
   */
  netBetween(userId: number, from: LocalDate, before: LocalDate): Promise<Cents>;
  /** Ingresos con fecha en [from, before). */
  incomeBetween(userId: number, from: LocalDate, before: LocalDate): Promise<Cents>;
  /** Gasto que cuenta contra el límite del día (sin pagos fijos reservados, salvo su exceso). De una compra en cuotas, solo una. */
  spentOn(userId: number, date: LocalDate): Promise<Cents>;
  /** Días con algún movimiento en [from, to] y su gasto que cuenta (misma regla que spentOn). */
  activityBetween(userId: number, from: LocalDate, to: LocalDate): Promise<{ date: LocalDate; spentCents: Cents }[]>;
  /** Presupuestos ya fijados en [from, to]. */
  snapshotBudgetsBetween(userId: number, from: LocalDate, to: LocalDate): Promise<{ date: LocalDate; budgetCents: Cents }[]>;
  getSnapshot(userId: number, date: LocalDate): Promise<DailyBudget | null>;
  saveSnapshot(userId: number, budget: DailyBudget, computedAt: number): Promise<void>;
  deleteSnapshot(userId: number, date: LocalDate): Promise<void>;
  /** Quita los de `from` en adelante calculados después de `now`: el reloj del teléfono estuvo adelantado. */
  discardFutureSnapshots(userId: number, from: LocalDate, now: number): Promise<void>;
}

export interface SavingsRepository {
  /** Monto positivo aparta; negativo retira. goalId null = ahorro del mes. Un `requestId` ya usado no inserta. */
  add(userId: number, date: LocalDate, amountCents: Cents, goalId: number | null, requestId?: string): Promise<void>;
  /** Todo lo apartado (ahorro + metas) con fecha < before. */
  totalBefore(userId: number, before: LocalDate): Promise<Cents>;
  /** Ahorro general, sin lo que es de una meta. Sin límite de fecha: si el reloj retrocede, lo ya retirado sigue retirado. */
  generalTotal(userId: number): Promise<Cents>;
  /** Ahorro del mes (sin metas) con fecha < before. */
  monthlyBefore(userId: number, month: MonthKey, before: LocalDate): Promise<Cents>;
  /** Aportes y retiros de una meta, en orden de fecha. */
  goalEntries(userId: number, goalId: number): Promise<{ date: LocalDate; amountCents: Cents }[]>;
}
