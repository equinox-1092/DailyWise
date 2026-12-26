import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ExportSheet } from '@/app/features/backup/presentation/ExportSheet';
import { categoryLight } from '@/app/features/budget/domain/traffic-light';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import { TrendCard } from '@/app/features/insights/presentation/TrendCard';
import { WeekCard } from '@/app/features/insights/presentation/WeekCard';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { FirstTimeHint, TabHeader } from '@/app/main/session/shell-ui';
import { monthOf } from '@/app/shared/domain/calendar';
import { basisPointsOf } from '@/app/shared/domain/money';
import { t } from '@/app/shared/i18n';
import { Donut, LegendDot } from '@/app/shared/presentation/components/charts';
import { EmptyState, LoadError, ProgressBar, StatusPill } from '@/app/shared/presentation/components/feedback';
import { MonthPicker } from '@/app/shared/presentation/components/month-picker';
import { AppText, Button, Card, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Porciones de la dona antes de agrupar en "Otros". */
const SLICES = 3;

const Line = ({ label, cents }: { label: string; cents: number }) => (
  <Row style={{ justifyContent: 'space-between' }}>
    <AppText muted>{label}</AppText>
    <AppText variant="heading" money>
      {formatMoney(cents)}
    </AppText>
  </Row>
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
  const rest = rows.slice(SLICES).reduce((sum, r) => sum + r.spent, 0);
  const colors = [c.primary, c.accent, c.good];
  const parts = [
    ...rows.slice(0, SLICES).map((r, i) => ({ label: categoryLabel(r.cat.name), value: r.spent, color: colors[i] })),
    ...(rest > 0 ? [{ label: rows.length === SLICES + 1 ? categoryLabel(rows[SLICES].cat.name) : t('Otras'), value: rest, color: c.borderStrong }] : []),
  ];
  const limited = rows.filter((r) => r.cat.monthlyBudgetCents > 0);
  const unnecessary = totals ? basisPointsOf(totals.unnecessaryCents, totals.expenseCents) : 0;
  const empty = totals !== undefined && totals.expenseCents === 0 && totals.incomeCents === 0;

  return (
    <Screen header={<TabHeader title={t('Resumen')} />} fab>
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
          {weekError ? <LoadError text={t('No pudimos calcular tu semana.')} onRetry={invalidate} /> : week ? <WeekCard data={week} /> : <Skeleton parts={['bars', 'tiles']} />}
        </>
      ) : (
        <>
          <MonthPicker month={month} current={current} onChange={setMonth} />
          {error ? (
            <LoadError text={t('No pudimos calcular este mes.')} onRetry={invalidate} />
          ) : !totals ? (
            <Skeleton parts={['total', 'bars']} />
          ) : empty ? (
            <EmptyState
              icon="chart-donut"
              title={t('Sin datos este mes')}
              body={t('Registra un movimiento para verlo aquí.')}
              action={{ label: t('Registrar'), onPress: () => router.push('/registrar') }}
            />
          ) : (
            <>
              <Card>
                <Line label={t('Ingresos')} cents={totals.incomeCents} />
                <Line label={t('Gastos')} cents={totals.expenseCents} />
                <Line label={t('Balance')} cents={totals.incomeCents - totals.expenseCents} />
                {totals.expenseCents > 0 && (
                  <View style={{ alignItems: 'flex-start' }}>
                    <StatusPill
                      light={unnecessary > 2000 ? 'ROJO' : unnecessary > 1000 ? 'AMARILLO' : 'VERDE'}
                      text={t('{percent} innecesario', { percent: formatPercent(unnecessary) })}
                    />
                  </View>
                )}
              </Card>
              {/* Al cambiar de mes, la tendencia puede llegar después que los totales: no se muestra la de otro mes. */}
              {trend?.months.at(-1)?.month === month && <TrendCard key={month} data={trend} />}
              {parts.length > 0 && (
                <Card>
                  <AppText variant="heading">{t('Por categoría')}</AppText>
                  <Row gap={space.lg}>
                    <Donut key={month} parts={parts}>
                      <AppText variant="caption" muted>
                        {t('Total')}
                      </AppText>
                      <AppText variant="label" money numberOfLines={1} adjustsFontSizeToFit style={{ maxWidth: 76 }}>
                        {formatMoney(totals.expenseCents)}
                      </AppText>
                    </Donut>
                    <View style={{ flex: 1, gap: space.sm }}>
                      {parts.map((p) => (
                        <Row key={p.label} style={{ justifyContent: 'space-between' }}>
                          <View style={{ flex: 1 }}>
                            <LegendDot color={p.color} label={p.label} />
                          </View>
                          <AppText variant="caption" money>
                            {Math.round((p.value / totals.expenseCents) * 100)} %
                          </AppText>
                        </Row>
                      ))}
                    </View>
                  </Row>
                </Card>
              )}
              {limited.length > 0 && (
                <Card style={{ gap: space.lg }}>
                  <AppText variant="heading">{t('Presupuestos')}</AppText>
                  {limited.map(({ cat, spent }) => (
                    <View key={cat.id} style={{ gap: space.sm }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <AppText style={{ flex: 1 }} numberOfLines={1}>
                          {categoryLabel(cat.name)}
                        </AppText>
                        <AppText variant="caption" muted money>
                          {t('{spent} de {limit}', { spent: formatMoney(spent), limit: formatMoney(cat.monthlyBudgetCents) })}
                        </AppText>
                      </Row>
                      <ProgressBar ratio={spent / cat.monthlyBudgetCents} light={categoryLight(spent, cat.monthlyBudgetCents)} />
                    </View>
                  ))}
                </Card>
              )}
            </>
          )}
        </>
      )}
      <Button label={t('Exportar')} icon="export-variant" kind="secondary" onPress={() => setExporting(true)} />
      <ExportSheet visible={exporting} initialMonth={view === 'MES' ? month : current} onClose={() => setExporting(false)} />
    </Screen>
  );
};
