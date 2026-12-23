import type { Movement } from '@/app/features/movements/domain/movement';
import { monthReportHtml, movementsCsv } from '@/app/features/backup/presentation/reports';

const m = (over: Partial<Movement>): Movement => ({
  id: 1, userId: 1, type: 'GASTO', amountCents: 123_450, date: '2026-12-05', categoryId: 1, description: '', paymentMethod: 'YAPE_PLIN',
  necessity: 'OPCIONAL', notes: '', fixedOccurrenceId: null, cardId: null, installments: 1, receipt: null, createdAt: 0, ...over,
});

describe('CSV', () => {
  it('BOM, dd/mm/aaaa, monto sin miles, comillas dobladas y fórmulas neutralizadas', () => {
    const csv = movementsCsv(
      [m({ description: 'Menú "ejecutivo", año', notes: '=HYPERLINK("x")' }), m({ id: 2, type: 'INGRESO', amountCents: 5, categoryId: null, necessity: null })],
      { 1: 'Comida' },
    );
    expect(csv.startsWith('﻿"Fecha"')).toBe(true);
    const [, first, second] = csv.slice(1).split('\r\n');
    expect(first).toBe('05/12/2026,Gasto,1234.50,"Comida","Menú ""ejecutivo"", año","Yape/Plin","Opcional","\'=HYPERLINK(""x"")"');
    expect(second).toBe('05/12/2026,Ingreso,0.05,"","","Yape/Plin","",""');
  });
});

describe('PDF (HTML)', () => {
  it('escapa todo texto del usuario', () => {
    const html = monthReportHtml({
      month: '2026-12',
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
