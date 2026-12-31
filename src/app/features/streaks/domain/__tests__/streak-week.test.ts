import type { DayResult } from '../daily-streak';
import { streakWeek } from '../streak-week';

const day = (date: string, outcome: DayResult['outcome'] = 'CUMPLIDO', isProtected = false): DayResult => ({ date, outcome, protected: isProtected, streak: 1 });
const OPENED = '2026-12-01';

it('va de lunes a domingo y cuenta los días cumplidos, no los que salvó un protector', () => {
  // Miércoles 30: terminaron lunes y martes.
  const week = streakWeek('2026-12-30', OPENED, [day('2026-12-27'), day('2026-12-28'), day('2026-12-29', 'EXCEDIDO', true)]);
  expect(week.days.map((d) => d.date)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  expect(week).toMatchObject({ done: 1, past: false });
});

it('un día excedido o sin registro no cuenta', () => {
  expect(streakWeek('2026-12-30', OPENED, [day('2026-12-28', 'EXCEDIDO'), day('2026-12-29', 'SIN_REGISTRO')]).done).toBe(0);
});

it('el lunes muestra la semana que acaba de terminar', () => {
  const all = Array.from({ length: 7 }, (_, i) => day(`2026-12-${21 + i}`));
  expect(streakWeek('2026-12-28', OPENED, all)).toMatchObject({ done: 7, past: true });
});

it('el lunes en que se crea la cuenta empieza con la semana nueva', () => {
  expect(streakWeek('2026-12-28', '2026-12-28', [])).toMatchObject({ done: 0, past: false });
});
