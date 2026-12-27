import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ExportSheet } from '@/app/features/backup/presentation/ExportSheet';
import { categoryLight } from '@/app/features/budget/domain/traffic-light';
import type { Category } from '@/app/features/categories/domain/category';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import { hasPast, TrendCard, versusPrevious } from '@/app/features/insights/presentation/TrendCard';
import { WeekCard } from '@/app/features/insights/presentation/WeekCard';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { FirstTimeHint, TabHeader } from '@/app/main/session/shell-ui';
import { monthOf } from '@/app/shared/domain/calendar';
import { basisPointsOf } from '@/app/shared/domain/money';
import { t } from '@/app/shared/i18n';
import { BigAmount } from '@/app/shared/presentation/components/day-ring';
import { EmptyState, LoadError, ProgressBar } from '@/app/shared/presentation/components/feedback';
import { MonthPicker } from '@/app/shared/presentation/components/month-picker';
import { AppText, Card, GroupTitle, Icon, IconButton, ListGroup, ListRow, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Una categoría: lo gastado, su barra contra el presupuesto y qué parte del mes fue. */
const CategoryLine = ({ cat, spent, total }: { cat: Category; spent: number; total: number }) => {
  const c = useTheme();
  const limit = cat.monthlyBudgetCents;
  const percent = Math.round((spent / total) * 100);
  const vars = { limit: formatMoney(limit), over: formatMoney(spent - limit), percent };
  return (
    <Row gap={space.md} style={{ minHeight: 68 }}>
      <Icon name={cat.icon} size={24} color={c.textMuted} />
      <View style={{ flex: 1, gap: space.xs }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <AppText variant="row" numberOfLines={1} style={{ flex: 1 }}>
            {categoryLabel(cat.name)}
          </AppText>
          <AppText variant="heading" money>
            {formatMoney(spent)}
          </AppText>
        </Row>
        <ProgressBar ratio={limit > 0 ? spent / limit : 0} light={limit > 0 ? categoryLight(spent, limit) : undefined} height={6} />
        <AppText variant="caption" muted money>
          {limit <= 0
            ? t('Sin límite, {percent} % del total', vars)
            : spent > limit
              ? t('{over} sobre {limit}, {percent} % del total', vars)
              : t('de {limit}, {percent} % del total', vars)}
        </AppText>
      </View>
    </Row>
  );
};

const Money = ({ cents }: { cents: number }) => (
  <AppText variant="heading" money>
    {formatMoney(cents)}
  </AppText>
);

/** Semana contra la anterior, y cada mes por categoría (los totales se calculan en SQL). */
export const SummaryScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const invalidate = useAppStore((s) => s.invalidate);
  const { movements, categoryCatalog, insights } = useContainer();
  const current = monthOf(useToday());
  const [view, setView] = useState<'SEMANA' | 'MES'>('SEMANA');
  const [month, setMonth] = useState(current);
  const [exporting, setExporting] = useState(false);

  const { data, error } = useAsync(async () => {
    const [totals, categories] = await Promise.all([movements.monthTotals(userId, month), categoryCatalog.listCategories(userId, true)]);
    const spent = new Map(totals.byCategory.map((x) => [x.categoryId, x.spentCents]));
    const rows = categories
      .map((cat) => ({ cat, spent: spent.get(cat.id) ?? 0 }))
      .filter((r) => r.spent > 0)
      .sort((a, b) => b.spent - a.spent);
    return { totals, rows };
  }, [userId, month]);
  const { data: trend } = useAsync(() => insights.monthTrend(userId, month), [userId, month]);
  const { data: week, error: weekError } = useAsync(() => insights.thisWeek(userId), [userId]);

  const totals = data?.totals;
  const rows = data?.rows ?? [];
  const unnecessary = totals ? basisPointsOf(totals.unnecessaryCents, totals.expenseCents) : 0;
  // Al cambiar de mes, la tendencia puede llegar después que los totales: no se muestra la de otro mes.
  const past = trend?.months.at(-1)?.month === month && hasPast(trend) ? trend : null;
  const versus = past && versusPrevious(past);
  const empty = totals !== undefined && totals.expenseCents === 0 && totals.incomeCents === 0;

  return (
    <Screen
      header={<TabHeader title={t('Resumen')} right={<IconButton icon="export-variant" label={t('Exportar')} onPress={() => setExporting(true)} />} />}
      fab="bar"
    >
      <SegmentedControl
        options={[
          { value: 'SEMANA', label: t('Semana') },
          { value: 'MES', label: t('Mes') },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'SEMANA' ? (
        <>
          <FirstTimeHint hintKey="resumen" text={t('Tu semana frente a la anterior. En Mes, cada categoría.')} />
          {weekError ? <LoadError text={t('No pudimos calcular tu semana.')} onRetry={invalidate} /> : week ? <WeekCard data={week} /> : <Skeleton parts={['figure', 'bars', 'group']} />}
        </>
      ) : (
        <>
          <MonthPicker month={month} current={current} onChange={setMonth} />
          {error ? (
            <LoadError text={t('No pudimos calcular este mes.')} onRetry={invalidate} />
          ) : !totals ? (
            <Skeleton parts={['figure', 'group', 'bars']} />
          ) : empty ? (
            <EmptyState
              icon="chart-bar"
              title={t('Sin datos este mes')}
              body={t('Registra un movimiento para verlo aquí.')}
              action={{ label: t('Registrar'), onPress: () => router.push('/registrar') }}
            />
          ) : (
            <>
              <View style={{ alignItems: 'center', gap: space.xs }}>
                <AppText muted>{t('Gastaste')}</AppText>
                <BigAmount text={formatMoney(totals.expenseCents)} size={40} />
                {versus && (
                  <AppText variant="note" money color={versus.up ? c.warn : c.good} style={{ textAlign: 'center' }}>
                    {versus.text}
                  </AppText>
                )}
              </View>
              <ListGroup>
                <ListRow icon="cash-plus" title={t('Ingresos')} right={<Money cents={totals.incomeCents} />} />
                <ListRow icon="scale-balance" title={t('Balance')} right={<Money cents={totals.incomeCents - totals.expenseCents} />} />
                {totals.expenseCents > 0 && (
                  <ListRow
                    icon="close-octagon-outline"
                    tone={unnecessary > 2000 ? 'bad' : unnecessary > 1000 ? 'warn' : undefined}
                    title={t('Innecesario')}
                    detail={unnecessary > 2000 ? t('Es mucho para un mes') : unnecessary > 1000 ? t('Puedes bajarlo') : undefined}
                    right={<AppText variant="heading">{formatPercent(unnecessary)}</AppText>}
                  />
                )}
              </ListGroup>
              {rows.length > 0 && (
                <View style={{ gap: space.sm }}>
                  <GroupTitle title={t('Por categoría y presupuesto')} />
                  <Card style={{ gap: space.sm }}>
                    {rows.map((r) => (
                      <CategoryLine key={r.cat.id} {...r} total={totals.expenseCents} />
                    ))}
                  </Card>
                </View>
              )}
              {past && <TrendCard key={month} {...past} />}
            </>
          )}
        </>
      )}
      <ExportSheet visible={exporting} initialMonth={view === 'MES' ? month : current} onClose={() => setExporting(false)} />
    </Screen>
  );
};
