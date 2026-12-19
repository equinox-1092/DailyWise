import { View } from 'react-native';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import type { WeekInsights } from '@/app/features/insights/application/insights';
import type { Advice } from '@/app/features/insights/domain/advice';
import { t } from '@/app/shared/i18n';
import { AmountText } from '@/app/shared/presentation/components/amount-text';
import { BarChart, LegendDot } from '@/app/shared/presentation/components/charts';
import { EmptyState, Notice, Pill } from '@/app/shared/presentation/components/feedback';
import { AppText, Card, Icon, type IconName, Row, type Tone, toneOf } from '@/app/shared/presentation/components/primitives';
import { daysText, formatMoney, fullDate, weekInitials } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

type Tip = { tone: Tone; icon: IconName; text: string };

/** SEMANA_SUBE y SEMANA_BAJA no salen aquí: la etiqueta de cambio y las dos tarjetas ya lo dicen. */
const tipOf = (a: Advice, name: (id: number) => string): Tip | null => {
  if (a.kind === 'RITMO_CATEGORIA')
    return {
      tone: 'warn',
      icon: 'speedometer',
      text: t('{name}: a este ritmo llegas a {projected} de {budget}. Quedan {left} para {days}.', {
        name: name(a.categoryId),
        projected: formatMoney(a.projectedCents),
        budget: formatMoney(a.budgetCents),
        left: formatMoney(a.budgetCents - a.spentCents),
        days: daysText(a.daysLeft),
      }),
    };
  if (a.kind === 'INNECESARIO_SEMANA')
    return { tone: 'warn', icon: 'cart-remove', text: t('{amount} en gastos innecesarios esta semana.', { amount: formatMoney(a.unnecessaryCents) }) };
  return null;
};

const ChangeCard = ({ tone, icon, title, name, detail }: { tone: 'good' | 'warn'; icon: IconName; title: string; name: string; detail: string }) => {
  const look = toneOf(useTheme(), tone);
  return (
    <Card tone={tone} style={{ flex: 1, gap: space.xs }}>
      <Row gap={space.xs}>
        <Icon name={icon} size={16} color={look.icon} />
        <AppText variant="caption" color={look.fg} style={{ flex: 1 }}>
          {title}
        </AppText>
      </Row>
      <AppText variant="heading" color={look.fg} numberOfLines={2}>
        {name}
      </AppText>
      <AppText variant="caption" money color={look.fg}>
        {detail}
      </AppText>
    </Card>
  );
};

/** Semana de lunes a hoy contra los mismos días de la semana pasada. */
export const WeekCard = ({ data }: { data: WeekInsights }) => {
  const c = useTheme();
  const { week, advice, categoryNames, days } = data;
  if (week.dailyCents === 0 && week.fixedCents === 0 && days.every((d) => d.previousCents === 0))
    return <EmptyState icon="chart-bar" title={t('Sin gastos esta semana')} body={t('Registra uno para ver tu semana.')} />;

  const name = (id: number) => (categoryNames[id] ? categoryLabel(categoryNames[id]) : t('Otra categoría'));
  const percent = week.previousDailyCents > 0 ? Math.round((week.changeCents / week.previousDailyCents) * 100) : null;
  const initials = weekInitials();
  const tips = advice.map((a) => tipOf(a, name)).filter((x) => x !== null);
  return (
    <>
      <Card>
        <View>
          <Row style={{ justifyContent: 'space-between' }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {t('Gasto semanal')}
            </AppText>
            {percent !== null && (
              <Pill
                tone={percent > 0 ? 'warn' : 'good'}
                icon={percent > 0 ? 'trending-up' : percent < 0 ? 'trending-down' : 'equal'}
                text={`${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)} %`}
              />
            )}
          </Row>
          <AmountText variant="display" text={formatMoney(week.dailyCents)} />
          <AppText variant="caption" muted money>
            {week.fixedCents > 0
              ? t('Sin contar {amount} de pagos fijos', { amount: formatMoney(week.fixedCents) })
              : t('De lunes a hoy, frente a los mismos días')}
          </AppText>
        </View>
        <BarChart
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
        <Row gap={space.lg} style={{ justifyContent: 'center' }}>
          <LegendDot color={c.primary} label={t('Esta semana')} />
          <LegendDot color={c.borderStrong} label={t('Anterior')} />
        </Row>
      </Card>
      {(week.biggestDrop || week.biggestRise) && (
        <Row gap={space.md} style={{ alignItems: 'stretch' }}>
          {week.biggestDrop && (
            <ChangeCard
              tone="good"
              icon="trending-down"
              title={t('Mejoraste en')}
              name={name(week.biggestDrop.categoryId)}
              detail={t('{amount} menos', { amount: formatMoney(week.biggestDrop.dropCents) })}
            />
          )}
          {week.biggestRise && (
            <ChangeCard
              tone="warn"
              icon="alert-outline"
              title={t('Recorta en')}
              name={name(week.biggestRise.categoryId)}
              detail={t('{amount} más', { amount: formatMoney(week.biggestRise.riseCents) })}
            />
          )}
        </Row>
      )}
      {tips.map((tip) => (
        <Notice key={tip.icon} {...tip} />
      ))}
    </>
  );
};
