import { clampDate, inMonths, turnWheel, wheelColumns } from '../date-wheel';

const past = { min: '2024-02-10', max: '2026-12-26' };
const future = { min: '2026-12-27', max: '2036-12-31' };

it('solo ofrece fechas posibles', () => {
  expect(wheelColumns('2026-12-20', past)).toMatchObject({ year: [2024, 2025, 2026], day: expect.arrayContaining([1, 26]) });
  expect(wheelColumns('2026-12-20', past).day).toHaveLength(26); // nada futuro
  expect(wheelColumns('2024-02-15', past).month[0]).toBe(2);
  expect(wheelColumns('2024-02-15', past).day).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);
  expect(wheelColumns('2026-12-28', future).month).toEqual([12]);
});

it('ajusta el día al cambiar de mes o de año', () => {
  expect(turnWheel('2027-01-31', 'month', 2, future)).toBe('2027-02-28');
  expect(turnWheel('2028-02-29', 'year', 2029, future)).toBe('2029-02-28');
  expect(turnWheel('2027-03-05', 'day', 9, future)).toBe('2027-03-09');
});

it('nunca se sale de los límites', () => {
  expect(turnWheel('2025-12-31', 'year', 2026, past)).toBe('2026-12-26');
  expect(turnWheel('2027-05-05', 'year', 2026, future)).toBe('2026-12-27');
  expect(clampDate('1999-01-01', past)).toBe('2024-02-10');
});

it('suma meses sin pasarse de fin de mes', () => {
  expect(inMonths('2026-11-30', 3)).toBe('2027-02-28');
  expect(inMonths('2026-12-26', 12)).toBe('2027-12-26');
});
