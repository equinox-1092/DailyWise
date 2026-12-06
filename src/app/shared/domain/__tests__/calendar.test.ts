import {
  addDays,
  addMonths,
  dateInMonth,
  diffDays,
  endOfMonth,
  isValidLocalDate,
  limaToday,
  startOfWeek,
} from '@/app/shared/domain/calendar';

describe('calendar (America/Lima, UTC−5)', () => {
  it('usa la fecha de Lima, no la UTC, cerca de medianoche', () => {
    // 2026-12-06 03:00 UTC = 2026-12-05 22:00 en Lima
    expect(limaToday(Date.UTC(2026, 11, 6, 3, 0))).toBe('2026-12-05');
    // 2026-12-06 05:00 UTC = 2026-12-06 00:00 en Lima
    expect(limaToday(Date.UTC(2026, 11, 6, 5, 0))).toBe('2026-12-06');
  });

  it('cruza mes y año', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
  });

  it('ajusta el día 31 a fin de mes', () => {
    expect(dateInMonth('2027-02', 31)).toBe('2027-02-28');
    expect(dateInMonth('2026-11', 31)).toBe('2026-11-30');
    expect(endOfMonth('2028-02')).toBe('2028-02-29');
  });

  it('valida fechas reales', () => {
    expect(isValidLocalDate('2027-02-29')).toBe(false);
    expect(isValidLocalDate('2028-02-29')).toBe(true);
    expect(isValidLocalDate('05/12/2026')).toBe(false);
  });

  it('calcula diferencias y semanas (lunes a domingo)', () => {
    expect(diffDays('2026-12-16', '2026-12-29')).toBe(13);
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30'); // domingo → lunes anterior
    expect(startOfWeek('2026-12-07')).toBe('2026-12-07');
  });
});
