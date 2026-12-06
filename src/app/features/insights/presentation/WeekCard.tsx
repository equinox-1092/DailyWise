import type { WeekInsights } from '@/app/features/insights/application/insights';
import type { Advice } from '@/app/features/insights/domain/advice';
import { AppText, Card, Icon, type IconName, Row } from '@/app/shared/presentation/components/primitives';
import { formatDate, formatMoney, plural } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';

const adviceLook = (a: Advice, names: Record<number, string>): { icon: IconName; text: string } => {
  const name = (id: number | null) => (id === null ? '' : (names[id] ?? 'una categoría'));
  switch (a.kind) {
    case 'RITMO_CATEGORIA':
      return {
        icon: 'speedometer',
        text: `A este ritmo, en ${name(a.categoryId)} gastarás ${formatMoney(a.projectedCents)} este mes y tu presupuesto es ${formatMoney(a.budgetCents)}. Te quedan ${formatMoney(a.budgetCents - a.spentCents)} para ${plural(a.daysLeft, 'día', 'días')}.`,
      };
    case 'SEMANA_SUBE':
      return {
        icon: 'trending-up',
        text: `Esta semana gastaste ${formatMoney(a.changeCents)} más que a esta altura de la semana pasada${a.categoryId !== null ? `; lo que más subió fue ${name(a.categoryId)} (+${formatMoney(a.riseCents)})` : ''}.`,
      };
    case 'INNECESARIO_SEMANA':
      return {
        icon: 'cart-remove',
        text: `Esta semana marcaste ${formatMoney(a.unnecessaryCents)} como innecesario. Es lo más fácil de recortar la próxima.`,
      };
    case 'SEMANA_BAJA':
      return { icon: 'trending-down', text: `Vas ${formatMoney(a.savedCents)} por debajo de la semana pasada a esta altura. Sigue así.` };
  }
};

/** Semana de lunes a hoy contra los mismos días de la semana pasada, con hasta 3 consejos. */
export const WeekCard = ({ data }: { data: WeekInsights }) => {
  const c = useTheme();
  const { week, advice, categoryNames } = data;
  const empty = week.dailyCents === 0 && week.fixedCents === 0 && week.previousDailyCents === 0 && week.incomeCents === 0;
  const change = week.changeCents;
  // Si un consejo ya habla del cambio frente a la semana pasada, no se repite la cifra.
  const tipCoversChange = advice.some((a) => a.kind === 'SEMANA_SUBE' || a.kind === 'SEMANA_BAJA');
  return (
    <Card>
      <AppText variant="heading">Esta semana</AppText>
      <AppText variant="caption" muted>
        Del {formatDate(week.from)} a hoy, comparado con los mismos días de la semana pasada.
      </AppText>
      {empty ? (
        <AppText muted>Aún no hay gastos esta semana ni la anterior. Cuando registres, verás aquí cómo vas.</AppText>
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <AppText muted>Gasto del día a día</AppText>
            <AppText variant="heading" money>{formatMoney(week.dailyCents)}</AppText>
          </Row>
          {week.fixedCents > 0 && (
            <Row style={{ justifyContent: 'space-between' }}>
              <AppText muted>Pagos fijos</AppText>
              <AppText money>{formatMoney(week.fixedCents)}</AppText>
            </Row>
          )}
          {week.previousDailyCents > 0 && !tipCoversChange && (
            <Row>
              <Icon name={change > 0 ? 'arrow-up' : change < 0 ? 'arrow-down' : 'equal'} size={18} color={change > 0 ? c.warn : c.good} />
              <AppText money style={{ flex: 1 }}>
                {change === 0 ? 'Igual que la semana pasada' : `${formatMoney(Math.abs(change))} ${change > 0 ? 'más' : 'menos'} que la semana pasada`}
              </AppText>
            </Row>
          )}
          {week.topCategory && (
            <AppText muted money>
              Donde más gastaste: {categoryNames[week.topCategory.categoryId] ?? 'otra categoría'} ({formatMoney(week.topCategory.spentCents)})
            </AppText>
          )}
          {advice.map((a) => {
            const look = adviceLook(a, categoryNames);
            return (
              <Row key={a.kind} style={{ alignItems: 'flex-start' }}>
                <Icon name={look.icon} size={20} color={c.primary} />
                <AppText style={{ flex: 1 }}>{look.text}</AppText>
              </Row>
            );
          })}
        </>
      )}
    </Card>
  );
};
