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
}
