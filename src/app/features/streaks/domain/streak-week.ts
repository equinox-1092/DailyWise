import { addDays, type LocalDate, startOfWeek } from '@/app/shared/domain/calendar';
import type { DayResult } from './daily-streak';

export interface StreakWeek {
  /** De lunes a domingo; sin resultado, los días que aún no terminan o anteriores a la cuenta. */
  days: { date: LocalDate; result: DayResult | null }[];
  /** Días que suman a la racha. */
  done: number;
  /** Es la semana pasada: los lunes todavía no hay días terminados en la nueva. */
  past: boolean;
}

/** Desde qué lunes se muestra la semana. Hoy cuenta cuando termina: la semana completa recién se ve el lunes siguiente. */
export const weekShown = (today: LocalDate, openingDate: LocalDate): { from: LocalDate; past: boolean } => {
  const monday = startOfWeek(today);
  const past = today === monday && openingDate < monday;
  return { from: past ? addDays(monday, -7) : monday, past };
};

export const streakWeek = (today: LocalDate, openingDate: LocalDate, results: readonly DayResult[]): StreakWeek => {
  const { from, past } = weekShown(today, openingDate);
  const byDate = new Map(results.map((r) => [r.date, r]));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(from, i);
    return { date, result: byDate.get(date) ?? null };
  });
  return { days, past, done: days.filter(({ result }) => result && (result.protected || result.outcome === 'CUMPLIDO')).length };
};
