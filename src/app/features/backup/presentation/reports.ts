import { type LocalDate, type MonthKey, monthOf } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import { type Movement, titleOf } from '@/app/features/movements/domain/movement';
import type { MonthTotals } from '@/app/features/movements/domain/movement-repository';
import { METHOD_LABEL, NECESSITY_LABEL } from '@/app/features/movements/presentation/labels';
import { getLang, t } from '@/app/shared/i18n';
import { formatDate, formatMoney, formatPercent, fullDate, monthLabel } from '@/app/shared/presentation/format/format';
import { brandLogoSvg } from '@/app/shared/presentation/theme/brand-shape';
import { light as c } from '@/app/shared/presentation/theme/palette';

/** "1234.50": sin separador de miles, para que la hoja de cálculo lo lea como número. */
const plainAmount = (cents: Cents) => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;

/** Texto entre comillas; una celda que empieza con = + - @ se neutraliza para que no se ejecute como fórmula. */
const cell = (text: string) => `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;

const csvHeader = () => [t('Fecha'), t('Tipo'), t('Monto (S/)'), t('Categoría'), t('Descripción'), t('Lugar'), t('Método de pago'), t('Necesidad'), t('Notas')];

/** CSV con BOM UTF-8 (para que Excel muestre ñ y tildes) y fin de línea CRLF. */
export const movementsCsv = (movements: readonly Movement[], categoryNames: Record<number, string>): string => {
  const lines = movements.map((m) =>
    [
      formatDate(m.date),
      m.type === 'INGRESO' ? t('Ingreso') : t('Gasto'),
      plainAmount(m.amountCents),
      cell(m.categoryId === null ? '' : (categoryNames[m.categoryId] ?? '')),
      cell(m.description),
      cell(m.place),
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
  today: LocalDate;
  totals: MonthTotals;
  /** De más antiguo a más reciente. */
  movements: readonly Movement[];
  categoryNames: Record<number, string>;
  categoryBudgets: Record<number, Cents>;
}

/** Sin fuentes propias: la página se imprime apenas carga y no las esperaría. */
const REPORT_CSS = `
@page{size:A4;margin:14mm 14mm 16mm;@bottom-right{content:counter(page) " / " counter(pages);font:8pt sans-serif;color:${c.textMuted}}}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font:10pt/1.4 Roboto,sans-serif;color:${c.text};margin:0}
header{display:flex;align-items:center;gap:7pt;padding-bottom:10pt;border-bottom:1.5pt solid ${c.primary}}
header strong{font-size:13pt}header span{margin-left:auto;color:${c.textMuted};font-size:9pt}
h1{font-size:22pt;line-height:1.2;margin:16pt 0 2pt}h2{font-size:13pt;margin:22pt 0 6pt;break-after:avoid}
.muted{color:${c.textMuted}}.small{font-size:8.5pt}.over{color:${c.bad}}.in{color:${c.good}}
.sums{display:flex;gap:8pt;margin-top:14pt}.sums div{flex:1;background:${c.bg};border-radius:8pt;padding:9pt 11pt}
.sums .main{background:${c.primarySoft}}.sums span{display:block;color:${c.textMuted};font-size:9pt}.sums .main span{color:${c.onPrimarySoft}}
.sums strong{font-size:15pt;white-space:nowrap}
table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{break-inside:avoid}
td,th{padding:5pt 6pt;text-align:left;vertical-align:top;border-bottom:.5pt solid ${c.border}}
td:first-child,th:first-child{padding-left:0}td:last-child,th:last-child{padding-right:0}
th{white-space:nowrap;font-size:8.5pt;font-weight:500;color:${c.textMuted}}
.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.words{overflow-wrap:anywhere}
.day td{padding-top:11pt;font-weight:700;border-color:${c.borderStrong};break-after:avoid}
.track{height:5pt;margin-top:4pt;border-radius:3pt;background:${c.surfaceAlt}}.track i{display:block;height:100%;border-radius:3pt;background:${c.primary}}
`;

/** Parte de un total en puntos básicos enteros, sin decimales al mostrarse. */
const share = (part: Cents, total: Cents) => (total > 0 ? Math.round((part * 100) / total) * 100 : 0);

/** Reporte del mes en HTML para imprimir a PDF. Todo texto del usuario pasa por escapeHtml. */
export const monthReportHtml = ({ month, today, totals, movements, categoryNames, categoryBudgets }: MonthReport): string => {
  const name = (id: number | null) => escapeHtml(id === null ? '' : (categoryNames[id] ?? ''));
  const spent = totals.expenseCents;
  const sum = (label: string, cents: Cents, main = '') => `<div${main}><span>${label}</span><strong>${formatMoney(cents)}</strong></div>`;
  const ofSpending = (label: string, cents: Cents) =>
    `<tr><td>${label}</td><td class="n muted">${t('{percent} del gasto', { percent: formatPercent(share(cents, spent)) })}</td><td class="n">${formatMoney(cents)}</td></tr>`;

  const byCategory = [...totals.byCategory]
    .filter((x) => x.spentCents > 0)
    .sort((a, b) => b.spentCents - a.spentCents)
    .map((x) => {
      const budget = categoryBudgets[x.categoryId] ?? 0;
      // Los pagos fijos no gastan el límite: se reservan aparte.
      const over = budget > 0 ? x.spentCents - x.fixedCents - budget : 0;
      const limit = budget <= 0 ? t('Sin límite') : over > 0 ? t('Pasado por {amount}', { amount: formatMoney(over) }) : '';
      const percent = share(x.spentCents, spent);
      return (
        `<tr><td style="width:46%">${name(x.categoryId)}<div class="track"><i style="width:${percent / 100}%"></i></div></td>` +
        `<td class="n muted">${formatPercent(percent)}</td><td class="n">${formatMoney(x.spentCents)}</td>` +
        `<td class="n">${budget > 0 ? formatMoney(budget) : ''}<div class="small ${over > 0 ? 'over' : 'muted'}">${limit}</div></td></tr>`
      );
    })
    .join('');

  const days = new Map<LocalDate, Movement[]>();
  for (const m of movements) days.set(m.date, [...(days.get(m.date) ?? []), m]);
  const row = (m: Movement) => {
    const income = m.type === 'INGRESO';
    const category = income ? t('Ingreso') : name(m.categoryId);
    // Sin descripción, la categoría dice qué fue: una celda vacía parecería un error.
    const title = titleOf(m) ? escapeHtml(titleOf(m)) : category;
    const notes = m.notes.trim() ? `<div class="small muted">${escapeHtml(m.notes)}</div>` : '';
    return (
      `<tr><td class="words">${title}${notes}</td><td>${category}</td><td>${t(METHOD_LABEL[m.paymentMethod])}</td><td>${m.necessity ? t(NECESSITY_LABEL[m.necessity]) : ''}</td>` +
      `<td class="n${income ? ' in' : ''}">${income ? '+' : '−'}${formatMoney(m.amountCents)}</td></tr>`
    );
  };
  const rows = [...days]
    .map(([date, list]) => {
      const out = list.reduce((total, m) => (m.type === 'INGRESO' ? total : total + m.amountCents), 0);
      const total = out > 0 ? t('Gastado: {amount}', { amount: formatMoney(out) }) : '';
      return `<tr class="day"><td colspan="3">${fullDate(date)}</td><td colspan="2" class="n">${total}</td></tr>${list.map(row).join('')}`;
    })
    .join('');

  return `<!DOCTYPE html><html lang="${getLang()}"><head><meta charset="utf-8"><title>DailyWise ${escapeHtml(monthLabel(month))}</title><style>${REPORT_CSS}</style></head><body>
<header>${brandLogoSvg(24, c.primary)}<strong>DailyWise</strong><span>${t('Generado el {date}', { date: formatDate(today) })}</span></header>
<h1>${escapeHtml(monthLabel(month))}</h1>
<div class="muted">${month === monthOf(today) ? t('Mes en curso: los montos todavía pueden cambiar.') : t('Reporte del mes completo.')}</div>
<div class="sums">${sum(t('Ingresos'), totals.incomeCents)}${sum(t('Gastos'), spent)}${sum(t('Balance'), totals.incomeCents - spent, ' class="main"')}</div>
<table style="margin-top:10pt">${ofSpending(t('Pagos fijos'), totals.fixedCents)}${ofSpending(t('Gastos marcados como innecesarios'), totals.unnecessaryCents)}</table>
<h2>${t('Gasto por categoría')}</h2>
${byCategory ? `<table><thead><tr><th>${t('Categoría')}</th><th class="n">${t('Del gasto')}</th><th class="n">${t('Gastado')}</th><th class="n">${t('Presupuesto')}</th></tr></thead><tbody>${byCategory}</tbody></table>` : `<div class="muted">${t('Sin gastos este mes.')}</div>`}
<h2>${t('Movimientos')} (${movements.length})</h2>
${rows ? `<table><thead><tr><th>${t('Descripción')}</th><th>${t('Categoría')}</th><th>${t('Método de pago')}</th><th>${t('Necesidad')}</th><th class="n">${t('Monto')}</th></tr></thead><tbody>${rows}</tbody></table>` : `<div class="muted">${t('Sin movimientos este mes.')}</div>`}
</body></html>`;
};
