import type { MonthTrend } from '@/app/features/insights/application/insights';
import { t } from '@/app/shared/i18n';
import { BarChart, LegendDot } from '@/app/shared/presentation/components/charts';
import { Card, GroupTitle, Row } from '@/app/shared/presentation/components/primitives';
import { formatMoney, monthInText, monthLabel, shortMonth } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { View } from 'react-native';

/** Sin meses anteriores no hay nada que comparar. */
export const hasPast = ({ months }: MonthTrend): boolean => months.slice(0, -1).some((m) => m.expenseCents > 0 || m.incomeCents > 0);

/** El mes elegido contra el anterior, en una línea. `up`: gastó más. */
export const versusPrevious = ({ months, previousCents, partial }: MonthTrend): { text: string; up: boolean } => {
  const month = months[months.length - 1];
  const change = month.expenseCents - previousCents;
  const vars = { amount: formatMoney(Math.abs(change)), month: monthInText(months[months.length - 2].month, month.month) };
  const up = change > 0;
  if (previousCents === 0) return { text: t('Sin gastos en {month} para comparar', vars), up: false };
  if (change === 0) return { text: t('Igual que en {month}', vars), up };
  if (partial) return { text: up ? t('{amount} más que en {month} a esta altura', vars) : t('{amount} menos que en {month} a esta altura', vars), up };
  return { text: up ? t('{amount} más que en {month}', vars) : t('{amount} menos que en {month}', vars), up };
};

/** Gastos e ingresos de los últimos seis meses. */
export const TrendCard = ({ months }: MonthTrend) => {
  const c = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <GroupTitle title={t('Últimos 6 meses')} />
      <Card>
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
          <LegendDot color={c.track} label={t('Ingresos')} />
        </Row>
      </Card>
    </View>
  );
};
