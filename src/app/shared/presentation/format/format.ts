import type { LocalDate, MonthKey } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import { getLang, t } from '@/app/shared/i18n';

const MONTHS = {
  es: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const WEEKDAYS = {
  es: ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

const groupThousands = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Formato es-PE: "S/ 1,234.50". Implementado a mano para no depender de Intl en Hermes. */
export const formatMoney = (cents: Cents): string => {
  const sign = cents < 0 ? '−' : '';
  const abs = Math.abs(Math.trunc(cents));
  const soles = groupThousands(String(Math.floor(abs / 100)));
  return `${sign}S/ ${soles}.${String(abs % 100).padStart(2, '0')}`;
};

/** Monto para editar en un campo: "1234.5" → sin separador de miles. Vacío si no es un monto (-1 marca un campo inválido). */
export const centsToInput = (cents: Cents | null | undefined): string => {
  if (cents == null || !(cents >= 0)) return '';
  const decimals = cents % 100;
  return decimals === 0 ? String(cents / 100) : `${Math.floor(cents / 100)}.${String(decimals).padStart(2, '0')}`;
};

/** Lo que se va escribiendo en el teclado de montos, con separador de miles: "1234.5" → "S/ 1,234.5". */
export const typedMoney = (text: string): string => {
  const [int, dec] = (text || '0').split('.');
  return `S/ ${groupThousands(int)}${dec === undefined ? '' : `.${dec}`}`;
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

/** Una tecla más en una fecha que se escribe solo con números: las barras se ponen solas. "0512" → "05/12/" */
export const applyDateKey = (current: string, key: string): string => {
  const digits = current.replace(/\D/g, '');
  const next = key === 'CLEAR' ? '' : key === '⌫' ? digits.slice(0, -1) : (digits + key).slice(0, 8);
  // Al borrar no se repone la barra del final: si no, nunca se podría pasar de ella.
  const adding = next.length > digits.length;
  const cut = (at: number) => next.length > at || (adding && next.length === at);
  return `${next.slice(0, 2)}${cut(2) ? '/' : ''}${next.slice(2, 4)}${cut(4) ? '/' : ''}${next.slice(4)}`;
};

/** "Diciembre 2026" */
export const monthLabel = (month: MonthKey): string => {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[getLang()][m - 1]} ${y}`;
};

/** "Ago 2027" */
export const shortMonth = (month: MonthKey): string => {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[getLang()][m - 1].slice(0, 3)} ${y}`;
};

/** Iniciales de lunes a domingo. */
export const weekInitials = (): string[] => (getLang() === 'en' ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['L', 'M', 'M', 'J', 'V', 'S', 'D']);

const weekdayOf = (date: LocalDate): string => {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS[getLang()][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
};

/** Meses en minúscula en español ("mayo") y con mayúscula en inglés. */
export const monthNames = (): string[] => (getLang() === 'en' ? MONTHS.en : MONTHS.es.map((m) => m.toLowerCase()));

/** "Lunes 21 de diciembre"; con el año solo si no es el actual. `field`: sin día de la semana y siempre con año. */
export const longDate = (date: LocalDate, today: LocalDate, style: 'full' | 'short' | 'field' = 'full'): string => {
  const [y, m, d] = date.split('-').map(Number);
  const month = monthNames()[m - 1];
  const year = style === 'field' || (style === 'full' && date.slice(0, 4) !== today.slice(0, 4));
  if (getLang() === 'en') return `${style === 'full' ? `${weekdayOf(date)}, ` : ''}${month} ${d}${year ? `, ${y}` : ''}`;
  return `${style === 'full' ? `${weekdayOf(date)} ` : ''}${d} de ${month}${year ? ` de ${y}` : ''}`;
};

/** Inicial del día de la semana. */
export const weekdayShort = (date: LocalDate): string => weekdayOf(date).slice(0, 1);

/** "jueves", o "Thursday" en inglés. */
export const weekdayName = (date: LocalDate): string => (getLang() === 'en' ? weekdayOf(date) : weekdayOf(date).toLowerCase());

/** "Jueves 24": para una lista que ya dice de qué mes es. */
export const weekdayDate = (date: LocalDate): string => `${weekdayOf(date)} ${Number(date.slice(8))}`;

/** "diciembre", o "diciembre de 2025" si no es de este año. */
export const monthInText = (month: MonthKey, current: MonthKey): string => {
  const [y, m] = month.split('-');
  const name = monthNames()[Number(m) - 1];
  if (y === current.slice(0, 4)) return name;
  return getLang() === 'en' ? `${name} ${y}` : `${name} de ${y}`;
};

/** "Diciembre", o "Diciembre 2025" si no es de este año. */
export const monthTitle = (month: MonthKey, current: MonthKey): string =>
  month.slice(0, 4) === current.slice(0, 4) ? monthLabel(month).split(' ')[0] : monthLabel(month);

/** "Sábado 05/12/2026" */
export const fullDate = (date: LocalDate): string => `${weekdayOf(date)} ${formatDate(date)}`;

/** "Hoy", "Ayer" o "Martes 01/12/2026". */
export const dayLabel = (date: LocalDate, today: LocalDate, yesterday: LocalDate): string =>
  date === today ? t('Hoy') : date === yesterday ? t('Ayer') : fullDate(date);

/** Hora de Lima (UTC−5 fijo): "1:15 p. m." */
export const timeLabel = (ms: number): string => {
  const d = new Date(ms - 5 * 60 * 60 * 1000);
  const h = d.getUTCHours();
  const half = getLang() === 'en' ? (h < 12 ? 'a.m.' : 'p.m.') : h < 12 ? 'a. m.' : 'p. m.';
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${half}`;
};

/** Tiempo desde un momento: "Hoy", "Ayer" o "Hace 3 días". */
export const agoLabel = (days: number): string => (days <= 0 ? t('Hoy') : days === 1 ? t('Ayer') : t('Hace {n} días', { n: days }));

export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** El "S/" no se separa de su monto al cambiar de línea. */
export const together = (text: string): string => text.replaceAll('S/ ', 'S/\u00a0');

/** Lo más común: "1 día", "12 días". */
export const daysText = (n: number): string => plural(n, t('día'), t('días'));
