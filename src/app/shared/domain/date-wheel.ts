import { addDays, dateInMonth, dayOfMonth, daysInMonth, type LocalDate, maxDate, minDate, monthOf } from './calendar';

/** Primera y última fecha que se pueden elegir. */
export interface DateLimits {
  min: LocalDate;
  max: LocalDate;
}
export type DatePart = 'day' | 'month' | 'year';

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
const yearOf = (d: LocalDate) => Number(d.slice(0, 4));
const monthNumber = (d: LocalDate) => Number(d.slice(5, 7));
const monthKey = (year: number, month: number) => `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;

export const clampDate = (date: LocalDate, { min, max }: DateLimits): LocalDate => minDate(maxDate(date, min), max);

/** Lo que muestra cada columna: solo fechas posibles, así no hay forma de elegir una inválida. */
export const wheelColumns = (value: LocalDate, { min, max }: DateLimits): Record<DatePart, number[]> => {
  const year = yearOf(value);
  const month = monthOf(value);
  return {
    year: range(yearOf(min), yearOf(max)),
    month: range(year === yearOf(min) ? monthNumber(min) : 1, year === yearOf(max) ? monthNumber(max) : 12),
    day: range(month === monthOf(min) ? dayOfMonth(min) : 1, month === monthOf(max) ? dayOfMonth(max) : daysInMonth(month)),
  };
};

/** Mueve una columna. Si el día no existe en el mes nuevo, queda el último; si se sale del límite, queda el límite. */
export const turnWheel = (value: LocalDate, part: DatePart, to: number, limits: DateLimits): LocalDate => {
  const year = part === 'year' ? to : yearOf(value);
  const month = part === 'month' ? to : monthNumber(value);
  return clampDate(dateInMonth(monthKey(year, month), part === 'day' ? to : dayOfMonth(value)), limits);
};

/** Límites de siempre: lo que ya pasó, hasta hoy; lo que viene, desde mañana; o las dos cosas. */
export const pastDates = (today: LocalDate): DateLimits => ({ min: `${yearOf(today) - 10}-01-01`, max: today });
export const nextDates = (today: LocalDate, days = 30 * 365): DateLimits => ({ min: addDays(today, 1), max: addDays(today, days) });
export const anyDate = (today: LocalDate): DateLimits => ({ min: pastDates(today).min, max: nextDates(today).max });

/** Dentro de `months` meses, el mismo día. */
export const inMonths = (date: LocalDate, months: number): LocalDate => {
  const total = yearOf(date) * 12 + monthNumber(date) - 1 + months;
  return dateInMonth(monthKey(Math.floor(total / 12), (total % 12) + 1), dayOfMonth(date));
};
