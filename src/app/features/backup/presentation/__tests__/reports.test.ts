import type { Movement } from '@/app/features/movements/domain/movement';
import { type MonthReport, monthReportHtml, movementsCsv } from '@/app/features/backup/presentation/reports';

const m = (over: Partial<Movement>): Movement => ({
  id: 1, userId: 1, type: 'GASTO', amountCents: 123_450, date: '2026-12-05', categoryId: 1, description: '', paymentMethod: 'YAPE_PLIN',
  necessity: 'OPCIONAL', notes: '', fixedOccurrenceId: null, cardId: null, accountId: null, installments: 1, receipt: null, isSalary: null, place: '', placeAt: null, createdAt: 0, ...over,
});

describe('CSV', () => {
  it('BOM, dd/mm/aaaa, monto sin miles, comillas dobladas y fórmulas neutralizadas', () => {
    const csv = movementsCsv(
      [m({ description: 'Menú "ejecutivo", año', place: 'La Lucha', notes: '=HYPERLINK("x")' }), m({ id: 2, type: 'INGRESO', amountCents: 5, categoryId: null, necessity: null })],
      { 1: 'Comida' },
    );
    expect(csv.startsWith('﻿"Fecha"')).toBe(true);
    const [, first, second] = csv.slice(1).split('\r\n');
    expect(first).toBe('05/12/2026,Gasto,1234.50,"Comida","Menú ""ejecutivo"", año","La Lucha","Yape/Plin","Opcional","\'=HYPERLINK(""x"")"');
    expect(second).toBe('05/12/2026,Ingreso,0.05,"","","","Yape/Plin","",""');
  });
});

const report = (movements: Movement[], over: Partial<MonthReport> = {}) =>
  monthReportHtml({
    month: '2026-12', today: '2026-12-26', movements, categoryNames: { 1: 'Comida' }, categoryBudgets: { 1: 100_000 },
    totals: { incomeCents: 200_000, expenseCents: 123_450, unnecessaryCents: 0, fixedCents: 0, byCategory: [{ categoryId: 1, spentCents: 123_450, fixedCents: 0 }] },
    ...over,
  });

describe('PDF (HTML)', () => {
  it('agrupa por día con su total, y sin descripción muestra la categoría', () => {
    const html = report([m({ amountCents: 1_000 }), m({ id: 2, amountCents: 500 }), m({ id: 3, type: 'INGRESO', amountCents: 9_000, categoryId: null, necessity: null })]);
    expect(html.match(/class="day"/g)).toHaveLength(1);
    expect(html).toContain('Sábado 05/12/2026');
    expect(html).toContain('Gastado: S/ 15.00'); // el ingreso no cuenta como gasto del día
    expect(html).toContain('<td class="words">Comida</td>');
  });

  it('avisa si el mes sigue abierto y cuánto se pasó cada categoría', () => {
    expect(report([m({})])).toContain('Mes en curso');
    expect(report([m({})], { today: '2027-01-02' })).toContain('Reporte del mes completo.');
    expect(report([m({})])).toContain('Pasado por S/ 234.50');
  });

  it('escapa todo texto del usuario', () => {
    const html = monthReportHtml({
      month: '2026-12',
      today: '2026-12-26',
      totals: { incomeCents: 0, expenseCents: 123_450, unnecessaryCents: 0, fixedCents: 0, byCategory: [{ categoryId: 1, spentCents: 123_450, fixedCents: 0 }] },
      movements: [m({ description: '<img src=x onerror=alert(1)>' })],
      categoryNames: { 1: '<b>Comida</b> & "más"' },
      categoryBudgets: { 1: 100_000 },
    });
    expect(html).not.toMatch(/<img|<b>/);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;b&gt;Comida&lt;/b&gt; &amp; &quot;más&quot;');
    expect(html).toContain('Diciembre 2026');
    expect(html).toContain('S/ 1,234.50');
  });
});
