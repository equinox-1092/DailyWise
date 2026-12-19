import type { MonthKey } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import type { Movement } from '@/app/features/movements/domain/movement';
import type { MonthTotals } from '@/app/features/movements/domain/movement-repository';
import { METHOD_LABEL, NECESSITY_LABEL } from '@/app/features/movements/presentation/labels';
import { getLang, t } from '@/app/shared/i18n';
import { formatDate, formatMoney, monthLabel } from '@/app/shared/presentation/format/format';

/** "1234.50": sin separador de miles, para que la hoja de cálculo lo lea como número. */
const plainAmount = (cents: Cents) => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;

/** Texto entre comillas; una celda que empieza con = + - @ se neutraliza para que no se ejecute como fórmula. */
const cell = (text: string) => `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;

const csvHeader = () => [t('Fecha'), t('Tipo'), t('Monto (S/)'), t('Categoría'), t('Descripción'), t('Método de pago'), t('Necesidad'), t('Notas')];

/** CSV con BOM UTF-8 (para que Excel muestre ñ y tildes) y fin de línea CRLF. */
export const movementsCsv = (movements: readonly Movement[], categoryNames: Record<number, string>): string => {
  const lines = movements.map((m) =>
    [
      formatDate(m.date),
      m.type === 'INGRESO' ? t('Ingreso') : t('Gasto'),
      plainAmount(m.amountCents),
      cell(m.categoryId === null ? '' : (categoryNames[m.categoryId] ?? '')),
      cell(m.description),
      cell(t(METHOD_LABEL[m.paymentMethod])),
      cell(m.necessity ? t(NECESSITY_LABEL[m.necessity]) : ''),
      cell(m.notes),
    ].join(','),
  );
  return `﻿${[csvHeader().map(cell).join(','), ...lines].join('\r\n')}\r\n`;
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);

export interface MonthReport {
  month: MonthKey;
  totals: MonthTotals;
  movements: readonly Movement[];
  categoryNames: Record<number, string>;
  categoryBudgets: Record<number, Cents>;
}

/** Reporte del mes en HTML para imprimir a PDF. Todo texto del usuario pasa por escapeHtml. */
export const monthReportHtml = ({ month, totals, movements, categoryNames, categoryBudgets }: MonthReport): string => {
  const name = (id: number | null) => escapeHtml(id === null ? '' : (categoryNames[id] ?? ''));
  const byCategory = [...totals.byCategory]
    .sort((a, b) => b.spentCents - a.spentCents)
    .map((c) => {
      const budget = categoryBudgets[c.categoryId] ?? 0;
      return `<tr><td>${name(c.categoryId)}</td><td class="n">${formatMoney(c.spentCents)}</td><td class="n">${budget > 0 ? formatMoney(budget) : t('Sin límite')}</td></tr>`;
    })
    .join('');
  const rows = movements
    .map(
      (m) =>
        `<tr><td>${formatDate(m.date)}</td><td>${m.type === 'INGRESO' ? t('Ingreso') : name(m.categoryId)}</td><td>${escapeHtml(m.description)}</td>` +
        `<td class="n">${m.type === 'INGRESO' ? '+' : '−'}${formatMoney(m.amountCents).replace('−', '')}</td></tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html lang="${getLang()}"><head><meta charset="utf-8"><style>
body{font-family:sans-serif;color:#1B1D1F;font-size:11pt;margin:24pt}
h1{font-size:18pt;margin:0 0 4pt}h2{font-size:13pt;margin:18pt 0 6pt;color:#0F766E}
table{width:100%;border-collapse:collapse}td,th{padding:4pt 6pt;border-bottom:1px solid #DADBD6;text-align:left}
th{font-size:9pt;color:#5B5F63}.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.totals td{border:none;font-size:12pt}
</style></head><body>
<h1>DailyWise · ${escapeHtml(monthLabel(month))}</h1>
<table class="totals">
<tr><td>${t('Ingresos')}</td><td class="n">${formatMoney(totals.incomeCents)}</td></tr>
<tr><td>${t('Gastos')}</td><td class="n">${formatMoney(totals.expenseCents)}</td></tr>
<tr><td>${t('Balance')}</td><td class="n">${formatMoney(totals.incomeCents - totals.expenseCents)}</td></tr>
<tr><td>${t('Gastos marcados como innecesarios')}</td><td class="n">${formatMoney(totals.unnecessaryCents)}</td></tr>
</table>
<h2>${t('Gasto por categoría')}</h2>
<table><tr><th>${t('Categoría')}</th><th class="n">${t('Gastado')}</th><th class="n">${t('Presupuesto')}</th></tr>${byCategory || `<tr><td colspan="3">${t('Sin gastos este mes.')}</td></tr>`}</table>
<h2>${t('Movimientos')} (${movements.length})</h2>
<table><tr><th>${t('Fecha')}</th><th>${t('Categoría')}</th><th>${t('Descripción')}</th><th class="n">${t('Monto')}</th></tr>${rows || `<tr><td colspan="4">${t('Sin movimientos este mes.')}</td></tr>`}</table>
</body></html>`;
};
