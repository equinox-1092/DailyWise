import { DomainError } from '@/app/shared/domain/errors';
import { assertAmount, basisPointsOf, parseAmountInput, percentOf } from '@/app/shared/domain/money';

describe('money', () => {
  it('convierte texto del teclado a céntimos sin errores de coma flotante', () => {
    expect(parseAmountInput('12')).toBe(1200);
    expect(parseAmountInput('12.5')).toBe(1250);
    expect(parseAmountInput('0,10')).toBe(10);
    expect(parseAmountInput('19.99')).toBe(1999);
    expect(parseAmountInput('1.234')).toBeNull();
    expect(parseAmountInput('-5')).toBeNull();
    expect(parseAmountInput('')).toBeNull();
  });

  it('rechaza montos negativos, cero o con decimales', () => {
    expect(() => assertAmount(-100)).toThrow(DomainError);
    expect(() => assertAmount(0)).toThrow(DomainError);
    expect(() => assertAmount(10.5)).toThrow(DomainError);
    expect(assertAmount(1)).toBe(1);
  });

  it('calcula porcentajes redondeando hacia abajo', () => {
    expect(percentOf(300_000, 1_000)).toBe(30_000);
    expect(percentOf(999, 1_500)).toBe(149);
    expect(basisPointsOf(30_000, 300_000)).toBe(1_000);
    expect(basisPointsOf(100, 0)).toBe(0);
  });
});
