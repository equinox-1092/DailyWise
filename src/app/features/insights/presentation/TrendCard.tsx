import type { MonthTrend } from '@/app/features/insights/application/insights';
import { t } from '@/app/shared/i18n';
import { BarChart, LegendDot } from '@/app/shared/presentation/components/charts';
import { Pill } from '@/app/shared/presentation/components/feedback';
import { AppText, Card, Row } from '@/app/shared/presentation/components/primitives';
import { formatMoney, monthLabel, shortMonth } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** El mes elegido contra el anterior, y los seis últimos. Sin meses anteriores no hay nada que comparar. */
export const TrendCard = ({ data }: { data: MonthTrend }) => {
  const c = useTheme();
  const { months, previousCents, partial } = data;
  if (months.slice(0, -1).every((m) => m.expenseCents === 0 && m.incomeCents === 0)) return null;

  const change = months[months.length - 1].expenseCents - previousCents;
  const percent = previousCents > 0 ? Math.round((change / previousCents) * 100) : null;
  const vars = { amount: formatMoney(Math.abs(change)), month: monthLabel(months[months.length - 2].month) };
  let text = t('Sin gastos en {month} para comparar', vars);
  if (percent !== null) {
    if (change === 0) text = t('Igual que en {month}', vars);
    else if (partial) text = change > 0 ? t('{amount} más que en {month} a esta altura', vars) : t('{amount} menos que en {month} a esta altura', vars);
    else text = change > 0 ? t('{amount} más que en {month}', vars) : t('{amount} menos que en {month}', vars);
  }
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          {t('Últimos 6 meses')}
        </AppText>
        {percent !== null && (
          <Pill
            tone={change > 0 ? 'warn' : 'good'}
            icon={change > 0 ? 'trending-up' : change < 0 ? 'trending-down' : 'equal'}
            text={`${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)} %`}
          />
        )}
      </Row>
      <AppText variant="caption" muted money>
        {text}
      </AppText>
      <BarChart
        data={months.map((m) => ({
          label: shortMonth(m.month).split(' ')[0],
          current: m.expenseCents,
          previous: m.incomeCents,
          description: t('{month}: gastos {expense}, ingresos {income}', {
            month: monthLabel(m.month),
            expense: formatMoney(m.expenseCents),
            income: formatMoney(m.incomeCents),
          }),
        }))}
      />
      <Row gap={space.lg} style={{ justifyContent: 'center' }}>
        <LegendDot color={c.primary} label={t('Gastos')} />
        <LegendDot color={c.borderStrong} label={t('Ingresos')} />
      </Row>
    </Card>
  );
};
