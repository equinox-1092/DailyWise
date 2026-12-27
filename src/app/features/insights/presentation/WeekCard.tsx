import { View } from 'react-native';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import type { WeekInsights } from '@/app/features/insights/application/insights';
import type { Advice } from '@/app/features/insights/domain/advice';
import { t } from '@/app/shared/i18n';
import { BarChart, LegendDot } from '@/app/shared/presentation/components/charts';
import { EmptyState } from '@/app/shared/presentation/components/feedback';
import { AppText, Card, type IconName, ListGroup, ListRow, Row, type Tone } from '@/app/shared/presentation/components/primitives';
import { daysText, formatMoney, fullDate, weekInitials } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

type Tip = { tone: Tone; icon: IconName; title: string; detail?: string };

/** SEMANA_SUBE y SEMANA_BAJA no salen aquí: la cifra de arriba y las dos primeras filas ya lo dicen. */
const tipOf = (a: Advice, name: (id: number) => string): Tip | null => {
  if (a.kind === 'RITMO_CATEGORIA')
    return {
      tone: 'warn',
      icon: 'speedometer',
      title: t('{name} va rápido', { name: name(a.categoryId) }),
      detail: t('A este ritmo llegas a {projected} de {budget}. Quedan {left} para {days}', {
        projected: formatMoney(a.projectedCents),
        budget: formatMoney(a.budgetCents),
        left: formatMoney(a.budgetCents - a.spentCents),
        days: daysText(a.daysLeft),
      }),
    };
  if (a.kind === 'INNECESARIO_SEMANA') return { tone: 'warn', icon: 'alert-outline', title: t('{amount} en gastos innecesarios', { amount: formatMoney(a.unnecessaryCents) }) };
  return null;
};

/** Semana de lunes a hoy contra los mismos días de la semana pasada. */
export const WeekCard = ({ data }: { data: WeekInsights }) => {
  const c = useTheme();
  const { week, advice, categoryNames, days } = data;
  if (week.dailyCents === 0 && week.fixedCents === 0 && days.every((d) => d.previousCents === 0))
    return <EmptyState icon="chart-bar" title={t('Sin gastos esta semana')} body={t('Registra uno para ver tu semana.')} />;

  const name = (id: number) => (categoryNames[id] ? categoryLabel(categoryNames[id]) : t('Otra categoría'));
  const initials = weekInitials();
  const tips = advice.map((a) => tipOf(a, name)).filter((x) => x !== null);
  const change = Math.abs(week.changeCents);
  /** Sin semana anterior no hay con qué comparar: manda lo gastado. */
  const figure =
    week.previousDailyCents === 0
      ? { label: t('Esta semana gastaste'), text: formatMoney(week.dailyCents) }
      : change === 0
        ? { label: t('Igual que la semana pasada'), text: formatMoney(week.dailyCents) }
        : {
            label: t('Frente a la semana pasada, llevas'),
            text: week.changeCents > 0 ? t('{amount} más', { amount: formatMoney(change) }) : t('{amount} menos', { amount: formatMoney(change) }),
          };
  return (
    <>
      <View style={{ alignItems: 'center', gap: space.xs, paddingVertical: space.sm }}>
        <AppText muted style={{ textAlign: 'center' }}>
          {figure.label}
        </AppText>
        <AppText variant="display" money numberOfLines={1} adjustsFontSizeToFit>
          {figure.text}
        </AppText>
        <AppText variant="note" muted money style={{ textAlign: 'center' }}>
          {week.fixedCents > 0
            ? t('Sin contar {amount} de pagos fijos', { amount: formatMoney(week.fixedCents) })
            : t('De lunes a hoy, frente a los mismos días')}
        </AppText>
      </View>
      <Card>
        <BarChart
          height={180}
          before
          data={days.map((d, i) => ({
            label: initials[i],
            current: d.currentCents,
            previous: d.previousCents,
            description: t('{day}: {current}. Semana anterior: {previous}', {
              day: fullDate(d.date),
              current: formatMoney(d.currentCents),
              previous: formatMoney(d.previousCents),
            }),
          }))}
        />
        <Row gap={space.lg} style={{ justifyContent: 'center', flexWrap: 'wrap', rowGap: space.xs }}>
          <LegendDot color={c.primary} label={t('Esta, {amount}', { amount: formatMoney(week.dailyCents) })} />
          <LegendDot color={c.track} label={t('Anterior, {amount}', { amount: formatMoney(week.previousDailyCents) })} />
        </Row>
      </Card>
      {(week.biggestDrop || week.biggestRise || tips.length > 0) && (
        <ListGroup>
          {week.biggestDrop && (
            <ListRow
              icon="trending-down"
              tone="good"
              title={t('Mejoraste en {name}', { name: name(week.biggestDrop.categoryId) })}
              detail={t('{amount} menos', { amount: formatMoney(week.biggestDrop.dropCents) })}
            />
          )}
          {week.biggestRise && (
            <ListRow
              icon="trending-up"
              tone="warn"
              title={t('Recorta en {name}', { name: name(week.biggestRise.categoryId) })}
              detail={t('{amount} más', { amount: formatMoney(week.biggestRise.riseCents) })}
            />
          )}
          {tips.map((tip) => (
            <ListRow key={tip.icon} icon={tip.icon} tone={tip.tone} title={tip.title} detail={tip.detail} />
          ))}
        </ListGroup>
      )}
    </>
  );
};
