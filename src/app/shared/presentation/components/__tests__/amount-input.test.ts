/** Qué texto se acepta como monto. Regla: ante la duda se rechaza; nunca se quitan signos o letras para "arreglarlo". */
import { assertAmount, cleanAmountText, parseAmountInput, parsePercentInput } from '@/app/shared/domain/money';
import { applyKey } from '@/app/shared/presentation/components/amount-keypad';
import { applyDateKey, centsToInput } from '@/app/shared/presentation/format/format';

// El teclado se prueba como función: su dibujo necesita módulos nativos que no existen en Node.
jest.mock('@/app/shared/presentation/components/primitives', () => ({}));
jest.mock('@/app/shared/presentation/components/day-ring', () => ({}));
jest.mock('@/app/shared/presentation/theme/tokens', () => ({ radius: {}, space: {} }));

describe('parseAmountInput', () => {
  it.each([
    ['0', 0],
    ['0.00', 0],
    ['0.01', 1],
    ['5.5', 550],
    ['5.55', 555],
    ['5,50', 550],
    ['.5', 50],
    ['5.', 500],
    [' 12 ', 1_200],
    ['12\n', 1_200],
    ['1,000', 100_000],
    ['1,000.50', 100_050],
    ['S/ 25', 2_500],
    ['S/ 1,234.50', 123_450],
    ['999999.99', 99_999_999],
    ['1000000.01', 100_000_001],
  ])('%j → %d céntimos', (text, cents) => expect(parseAmountInput(text)).toBe(cents));

  it.each([
    '-5', '-0.01', '−5', '(5)', '+5', '', '   ', '.', '5.555', '1.000,50', '1,00,000', '1,000,50', '5..5', '25 soles', 'S/ -5', '1e3', '0x10',
    'abc', '🍕', '5🍕', '5\n5', '5 5', '٥', 'NaN', 'Infinity', '9'.repeat(30), "1'; DROP TABLE movements;--",
  ])('%j se rechaza', (text) => expect(parseAmountInput(text)).toBeNull());
});

describe('cleanAmountText: lo que puede quedar escrito en el campo', () => {
  it.each([['', ''], ['.', '.'], ['12.', '12.'], ['12,', '12.'], ['S/ 1,000.50', '1000.50']])('%j queda como %j', (text, shown) =>
    expect(cleanAmountText(text)).toBe(shown),
  );
  it.each(['-', '-5', '−5', '(5)', '5-', '12a', '5.555', '1e3'])('%j no entra', (text) => expect(cleanAmountText(text)).toBeNull());
});

describe('assertAmount', () => {
  it.each([0, -1, -500, 0.5, NaN, -Infinity])('%d → MONTO_INVALIDO', (v) =>
    expect(() => assertAmount(v)).toThrow(expect.objectContaining({ code: 'MONTO_INVALIDO', field: 'monto' })),
  );
  it.each([100_000_001, Number.MAX_SAFE_INTEGER + 2, Infinity])('%d → MONTO_MUY_ALTO', (v) =>
    expect(() => assertAmount(v)).toThrow(expect.objectContaining({ code: 'MONTO_MUY_ALTO', field: 'monto' })),
  );
  it.each([1, 99_999_999, 100_000_000])('%d es válido', (v) => expect(assertAmount(v)).toBe(v));
});

it('el teclado propio no puede producir un signo ni un tercer decimal', () => {
  const type = (keys: string[]) => keys.reduce(applyKey, '');
  expect(type(['.', '5', '5', '5'])).toBe('0.55');
  expect(type([...'123456789'])).toBe('1234567');
  expect(type(['0', '0', '5', '.', '.', '1'])).toBe('5.1');
});

it('un monto inválido guardado en un borrador no vuelve al campo como "-1.-1"', () => {
  expect([-1, NaN, null, undefined].map(centsToInput)).toEqual(['', '', '', '']);
  expect([0, 5, 1_250, 100_000].map(centsToInput)).toEqual(['0', '0.05', '12.50', '1000']);
});

it('porcentaje: de 0 a 100 con hasta 2 decimales', () => {
  expect(['0', '10', '12,5', '12.75', '100'].map(parsePercentInput)).toEqual([0, 1_000, 1_250, 1_275, 10_000]);
  expect(['', '-5', '−5', '100.01', '150', 'abc', '1e1', '5.555'].map(parsePercentInput)).toEqual(Array(8).fill(null));
});

describe('applyDateKey: la fecha se escribe solo con números', () => {
  const type = (keys: string, from = '') => [...keys].reduce(applyDateKey, from);
  it.each([
    ['0', '0'], ['05', '05/'], ['051', '05/1'], ['0512', '05/12/'], ['05122026', '05/12/2026'], ['051220269', '05/12/2026'],
  ])('%s → %s', (keys, shown) => expect(type(keys)).toBe(shown));
  it('borrar pasa por encima de las barras', () => {
    expect(type('⌫', '05/12/2026')).toBe('05/12/202');
    expect(type('⌫', '05/12/')).toBe('05/1');
    expect(type('⌫⌫⌫', '05/12/')).toBe('0');
    expect(applyDateKey('05/12/2026', 'CLEAR')).toBe('');
  });
});
