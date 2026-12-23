import { cardDues, closingFor, type CreditCard, installmentCents } from '../credit-card';

const card = (over: Partial<CreditCard> = {}): CreditCard => ({
  id: 1, name: 'Visa', closingDay: 20, dueDay: 5, openingCents: 0, createdOn: '2026-01-01', archived: false, ...over,
});
const buy = (date: string, amountCents: number, installments = 1) => ({ date, amountCents, installments });
const dates = (c: CreditCard, date: string, n = 1) => cardDues(c, [buy(date, n * 100, n)], 0).map((d) => d.dueDate);

it('la compra del día de corte entra en ese corte; la del día siguiente, en el próximo', () => {
  expect(closingFor(card(), '2026-12-20')).toBe('2026-12-20');
  expect(dates(card(), '2026-12-20')).toEqual(['2027-01-05']);
  expect(dates(card(), '2026-12-21')).toEqual(['2027-02-05']);
});

it('el pago puede caer en el mismo mes del corte; el mismo día no', () => {
  expect(dates(card({ closingDay: 5, dueDay: 28 }), '2026-12-03')).toEqual(['2026-12-28']);
  expect(dates(card({ closingDay: 20, dueDay: 20 }), '2026-12-03')).toEqual(['2027-01-20']);
});

it('en meses cortos usa el último día', () => {
  expect(dates(card({ closingDay: 31, dueDay: 30 }), '2027-01-31', 3)).toEqual(['2027-02-28', '2027-03-30', '2027-04-30']);
  // Febrero cierra y vence el 28: el pago de ese corte pasa a marzo, y el de enero queda en febrero.
  expect(dates(card({ closingDay: 30, dueDay: 31 }), '2027-02-10')).toEqual(['2027-03-31']);
});

it('las cuotas suman exacto, con los céntimos sobrantes en la primera', () => {
  expect([0, 1, 2].map((i) => installmentCents(1_000, 3, i))).toEqual([334, 333, 333]);
  expect(cardDues(card(), [buy('2026-12-01', 1_000, 3)], 0).map((d) => d.amountCents)).toEqual([334, 333, 333]);
});

it('lo pagado cubre primero lo más antiguo', () => {
  const dues = cardDues(card({ openingCents: 500 }), [buy('2026-01-10', 1_000, 2)], 800);
  expect(dues).toEqual([
    { dueDate: '2026-01-05', amountCents: 500, pendingCents: 0 },
    { dueDate: '2026-02-05', amountCents: 500, pendingCents: 200 },
    { dueDate: '2026-03-05', amountCents: 500, pendingCents: 500 },
  ]);
});
