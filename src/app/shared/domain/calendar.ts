/**
 * Fechas de negocio como texto 'YYYY-MM-DD' en hora de Lima.
 * Perú usa UTC−5 fijo sin horario de verano: un desfase constante es exacto y determinista.
 * Las cadenas ISO se comparan lexicográficamente (a < b equivale a "a es antes que b").
 */
export type LocalDate = string;
/** 'YYYY-MM' */
export type MonthKey = string;

const LIMA_OFFSET_MS = -5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const toUtcMs = (date: LocalDate): number => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

const fromUtcMs = (ms: number): LocalDate => new Date(ms).toISOString().slice(0, 10);

export const isValidLocalDate = (value: string): boolean => {
  const match = DATE_RE.exec(value);
  if (!match) return false;
  return fromUtcMs(toUtcMs(value)) === value;
};

export const limaToday = (nowMs: number): LocalDate => fromUtcMs(nowMs + LIMA_OFFSET_MS);

/** Fecha y hora de Lima → instante absoluto (ms). */
export const limaInstant = (date: LocalDate, hour: number): number => toUtcMs(date) + hour * 60 * 60 * 1000 - LIMA_OFFSET_MS;

export const addDays = (date: LocalDate, days: number): LocalDate =>
  fromUtcMs(toUtcMs(date) + days * DAY_MS);

/** Días de `from` a `to` (to − from). */
export const diffDays = (from: LocalDate, to: LocalDate): number =>
  Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);

export const monthOf = (date: LocalDate): MonthKey => date.slice(0, 7);

export const dayOfMonth = (date: LocalDate): number => Number(date.slice(8, 10));

export const daysInMonth = (month: MonthKey): number => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

export const startOfMonth = (month: MonthKey): LocalDate => `${month}-01`;

export const endOfMonth = (month: MonthKey): LocalDate =>
  `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;

export const addMonths = (month: MonthKey, count: number): MonthKey => {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + count;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
};

/** Fecha del día `day` del mes; 31 (o cualquier día que no exista) se ajusta a fin de mes. */
export const dateInMonth = (month: MonthKey, day: number): LocalDate =>
  `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, '0')}`;

/** 0 = domingo … 6 = sábado. */
export const weekday = (date: LocalDate): number => new Date(toUtcMs(date)).getUTCDay();

/** Lunes de la semana de `date` (semana de lunes a domingo). */
export const startOfWeek = (date: LocalDate): LocalDate => addDays(date, -((weekday(date) + 6) % 7));

export const minDate = (a: LocalDate, b: LocalDate): LocalDate => (a < b ? a : b);
export const maxDate = (a: LocalDate, b: LocalDate): LocalDate => (a > b ? a : b);
