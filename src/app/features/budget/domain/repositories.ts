import type { LocalDate, MonthKey } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { DailyBudget } from './daily-budget';
import type { FinancialProfile } from './financial-profile';
import type { DayIncome } from './salary';
import type { MonthSavings, MonthStart } from './savings';
import type { SavingsEntry } from './savings-history';

/** El monto de un día ya guardado. */
export interface StoredBudget extends DailyBudget {
  /** El menor monto con que se juzga ese día, si cambió el perfil. */
  capCents: Cents | null;
  /** Hay que calcularlo otra vez. */
  stale: boolean;
}

/** Con qué empezó un mes, cuando no se puede deducir de los movimientos. */
export interface SavingsMark extends MonthStart {
  month: MonthKey;
  /** La meta con la que terminó el mes anterior, si después cambió. */
  lastTargetCents: Cents | null;
}

export interface ProfileState {
  profile: FinancialProfile | null;
  tutorialSeen: boolean;
}

export interface ProfileRepository {
  get(userId: number): Promise<ProfileState>;
  save(userId: number, profile: FinancialProfile): Promise<void>;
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
  /** Ingresos por día en [from, to], en orden de fecha. */
  incomeByDay(userId: number, from: LocalDate, to: LocalDate): Promise<DayIncome[]>;
  /** Gasto que cuenta contra el límite del día (sin pagos fijos reservados, salvo su exceso). De una compra en cuotas, solo una. */
  spentOn(userId: number, date: LocalDate): Promise<Cents>;
  /** Días con algún movimiento en [from, to] y su gasto que cuenta (misma regla que spentOn). */
  activityBetween(userId: number, from: LocalDate, to: LocalDate): Promise<{ date: LocalDate; spentCents: Cents; firstAt: number }[]>;
  /** Con qué monto se juzga cada día ya fijado en [from, to]: el del día más lo que sobraba. `salaryCents`: el cobro que contó. */
  snapshotBudgetsBetween(userId: number, from: LocalDate, to: LocalDate): Promise<{ date: LocalDate; budgetCents: Cents; salaryCents: Cents }[]>;
  getSnapshot(userId: number, date: LocalDate): Promise<StoredBudget | null>;
  /** Sin `replace`, si ese día ya tiene uno se conserva. */
  saveSnapshot(userId: number, budget: Omit<StoredBudget, 'stale'>, computedAt: number, replace: boolean): Promise<void>;
  /** El de `date` se calculará otra vez; la racha recuerda el menor. */
  reopenSnapshot(userId: number, date: LocalDate): Promise<void>;
  /** Si ese día ya se pasó de su monto, la racha lo recuerda: lo que se retire después no lo arregla. */
  lockOverspent(userId: number, date: LocalDate): Promise<void>;
  /** Cuánto bajó el saldo por los gastos de ese día. Sin lo comprado con tarjeta, ni lo que ya estaba reservado de un pago fijo. */
  cashSpentOn(userId: number, date: LocalDate): Promise<Cents>;
  deleteSnapshot(userId: number, date: LocalDate): Promise<void>;
  hasFutureSnapshots(userId: number, from: LocalDate, now: number): Promise<boolean>;
  /** Quita los de `from` en adelante calculados después de `now`: el reloj del teléfono estuvo adelantado. */
  discardFutureSnapshots(userId: number, from: LocalDate, now: number): Promise<void>;
}

/** De dónde salió lo apartado. */
export interface SavingsSource {
  /** Se apartó solo. */
  auto?: boolean;
  incomeId?: number | null;
  /** null: la cuenta principal. */
  accountId?: number | null;
}

export interface SavingsRepository {
  /** Monto positivo aparta; negativo retira. goalId null = ahorro del mes. Un `requestId` ya usado no inserta: devuelve false. */
  add(userId: number, date: LocalDate, amountCents: Cents, goalId: number | null, requestId?: string, from?: SavingsSource): Promise<boolean>;
  /** Lo que se apartó de ese ingreso. */
  takenFrom(userId: number, incomeId: number): Promise<{ id: number; date: LocalDate; amountCents: Cents }[]>;
  /** Deja esa operación en `cents`; con 0, la quita. */
  resize(userId: number, id: number, cents: Cents): Promise<void>;
  /** Todo lo apartado (ahorro + metas) con fecha < before. */
  totalBefore(userId: number, before: LocalDate): Promise<Cents>;
  /** Ahorro general, sin lo que es de una meta. Sin límite de fecha: si el reloj retrocede, lo ya retirado sigue retirado. */
  generalTotal(userId: number): Promise<Cents>;
  /** Entradas y salidas del ahorro (sin metas), por mes, con fecha en [from, before). */
  movesByMonth(userId: number, from: LocalDate, before: LocalDate): Promise<{ month: MonthKey; inCents: Cents; outCents: Cents }[]>;
  /** Ahorro (sin metas) con fecha < before. */
  generalBefore(userId: number, before: LocalDate): Promise<Cents>;
  /** La última anotación hasta `month`. */
  lastMark(userId: number, month: MonthKey): Promise<SavingsMark | null>;
  hasMarkAfter(userId: number, month: MonthKey): Promise<boolean>;
  saveMark(userId: number, mark: SavingsMark): Promise<void>;
  removeMark(userId: number, month: MonthKey): Promise<void>;
  /** Entradas y salidas del ahorro del mes (sin metas) con fecha < before. */
  monthMoves(userId: number, month: MonthKey, before: LocalDate): Promise<MonthSavings>;
  /** Quita lo que se guardó con esa clave y lo devuelve; null si no existe. */
  removeByRequest(userId: number, requestId: string): Promise<{ date: LocalDate; cents: Cents } | null>;
  /** Aportes y retiros de una meta, en orden de fecha. */
  goalEntries(userId: number): Promise<{ goalId: number; date: LocalDate; amountCents: Cents }[]>;
  /** Todas las operaciones del ahorro, en orden de fecha. */
  entries(userId: number): Promise<SavingsEntry[]>;
}
