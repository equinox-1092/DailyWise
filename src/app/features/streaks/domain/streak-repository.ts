import type { LocalDate, MonthKey } from '@/app/shared/domain/calendar';
import type { MonthOutcome } from './monthly-streak';

/** Rachas al cierre de un mes. Un mes cerrado no se recalcula. */
export interface MonthClosure {
  month: MonthKey;
  dailyStreakEnd: number;
  dailyBestEnd: number;
  /** null: el mes no se evaluó para la racha mensual (mes incompleto al configurar). */
  savingsOutcome: MonthOutcome | null;
  monthlyStreakEnd: number;
  monthlyBestEnd: number;
}

export interface StreakRepository {
  confirmationsBetween(userId: number, from: LocalDate, to: LocalDate): Promise<LocalDate[]>;
  confirmNoSpend(userId: number, date: LocalDate, at: number): Promise<void>;
  removeConfirmation(userId: number, date: LocalDate): Promise<void>;
  lastClosure(userId: number): Promise<MonthClosure | null>;
  closureOf(userId: number, month: MonthKey): Promise<MonthClosure | null>;
  saveClosure(userId: number, closure: MonthClosure, at: number): Promise<void>;
  /** Quita los meses cerrados después de `now` o que aún no terminan: el reloj del teléfono estuvo adelantado. */
  discardFutureClosures(userId: number, currentMonth: MonthKey, now: number): Promise<void>;
  hasFutureClosures(userId: number, currentMonth: MonthKey, now: number): Promise<boolean>;
  /** Última fecha en que se usó la app, y la última segura antes de un salto grande hacia adelante. */
  lastSeen(userId: number): Promise<{ seen: LocalDate | null; trusted: LocalDate | null }>;
  markSeen(userId: number, date: LocalDate, trusted: LocalDate | null): Promise<void>;
}
