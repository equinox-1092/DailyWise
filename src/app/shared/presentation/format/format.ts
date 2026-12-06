import type { LocalDate, MonthKey } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

const groupThousands = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Formato es-PE: "S/ 1,234.50". Implementado a mano para no depender de Intl en Hermes. */
export const formatMoney = (cents: Cents): string => {
  const sign = cents < 0 ? '−' : '';
  const abs = Math.abs(Math.trunc(cents));
  const soles = groupThousands(String(Math.floor(abs / 100)));
  return `${sign}S/ ${soles}.${String(abs % 100).padStart(2, '0')}`;
};

/** Monto para editar en un campo: "1234.5" → sin separador de miles. */
export const centsToInput = (cents: Cents | null | undefined): string => {
  if (cents == null) return '';
  const decimals = cents % 100;
  return decimals === 0 ? String(cents / 100) : `${Math.floor(cents / 100)}.${String(decimals).padStart(2, '0')}`;
};

export const formatPercent = (bp: number): string => {
  const value = bp / 100;
  return `${Number.isInteger(value) ? value : value.toFixed(1)} %`;
};

/** dd/mm/aaaa */
export const formatDate = (date: LocalDate): string => date.split('-').reverse().join('/');

/** "dd/mm/aaaa" → "YYYY-MM-DD" o null. */
export const parseDateInput = (text: string): LocalDate | null => {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
};

export const monthLabel = (month: MonthKey): string => {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

const weekdayOf = (date: LocalDate): string => {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
};

/** "sábado 05/12/2026" */
export const fullDate = (date: LocalDate): string => `${weekdayOf(date)} ${formatDate(date)}`;

/** "Hoy", "Ayer" o "martes 01/12/2026". */
export const dayLabel = (date: LocalDate, today: LocalDate, yesterday: LocalDate): string => {
  if (date === today) return 'Hoy';
  if (date === yesterday) return 'Ayer';
  return `${weekdayOf(date)} ${formatDate(date)}`;
};

export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
