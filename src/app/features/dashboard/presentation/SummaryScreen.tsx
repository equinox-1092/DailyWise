import { router } from 'expo-router';
import { useState } from 'react';
import { monthOf } from '@/app/shared/domain/calendar';
import { basisPointsOf } from '@/app/shared/domain/money';
import { categoryLight } from '@/app/features/budget/domain/traffic-light';
import { EmptyState, ProgressBar, StatusPill } from '@/app/shared/presentation/components/feedback';
import { ExportMonth } from '@/app/features/backup/presentation/ExportMonth';
import { WeekCard } from '@/app/features/insights/presentation/WeekCard';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { MonthPicker } from '@/app/shared/presentation/components/month-picker';
import { AppText, Card, Icon, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';

const LIGHT_TEXT = { VERDE: 'Dentro del presupuesto', AMARILLO: 'Cerca del límite', ROJO: 'Pasaste el presupuesto' };

/** Historial por mes: totales y presupuesto por categoría con semáforo (todo calculado en SQL). */
export const SummaryScreen = () => {
  const userId = useUserId();
  const { movements, categoryCatalog, budget, insights } = useContainer();
  const current = monthOf(budget.today());
  const [month, setMonth] = useState(current);

  const { data } = useAsync(async () => {
    const [totals, categories] = await Promise.all([movements.monthTotals(userId, month), categoryCatalog.listCategories(userId, true)]);
    const spent = new Map(totals.byCategory.map((x) => [x.categoryId, x.spentCents]));
    const rows = categories
      .map((cat) => ({ cat, spent: spent.get(cat.id) ?? 0 }))
      .filter((r) => !r.cat.archived || r.spent > 0)
      .sort((a, b) => b.spent - a.spent);
    return { totals, rows };
  }, [userId, month]);

  const { data: week, error: weekError } = useAsync(() => insights.thisWeek(userId), [userId]);

  const totals = data?.totals;
  const unnecessaryShare = totals ? basisPointsOf(totals.unnecessaryCents, totals.expenseCents) : 0;

  return (
    <Screen>
      <AppText variant="title">Resumen</AppText>
      <FirstTimeHint hintKey="resumen" text="Arriba ves tu semana y consejos con tus propios números. Abajo, cada mes: cuánto entró, cuánto salió y cómo vas en cada categoría." />
      {weekError ? (
        <AppText>{describeError(weekError)}</AppText>
      ) : week ? (
        <WeekCard data={week} />
      ) : (
        <AppText muted>Calculando tu semana…</AppText>
      )}
      <MonthPicker month={month} current={current} onChange={setMonth} />
      {totals && (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <AppText muted>Ingresos</AppText>
            <AppText variant="heading" money>{formatMoney(totals.incomeCents)}</AppText>
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <AppText muted>Gastos</AppText>
            <AppText variant="heading" money>{formatMoney(totals.expenseCents)}</AppText>
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <AppText muted>Balance</AppText>
            <AppText variant="heading" money>{formatMoney(totals.incomeCents - totals.expenseCents)}</AppText>
          </Row>
          {totals.expenseCents > 0 && (
            <StatusPill
              light={unnecessaryShare > 2000 ? 'ROJO' : unnecessaryShare > 1000 ? 'AMARILLO' : 'VERDE'}
              text={`Innecesario: ${formatPercent(unnecessaryShare)} de tus gastos`}
            />
          )}
        </Card>
      )}
      {totals && totals.expenseCents === 0 && totals.incomeCents === 0 ? (
        <EmptyState
          icon="chart-donut"
          title="Aún no hay datos este mes"
          body="Cuando registres movimientos, verás aquí tus totales por categoría."
          action={{ label: 'Registrar', onPress: () => router.push('/registrar') }}
        />
      ) : (
        data?.rows.map(({ cat, spent }) => {
          const light = categoryLight(spent, cat.monthlyBudgetCents);
          return (
            <Card key={cat.id}>
              <Row>
                <Icon name={cat.icon} />
                <AppText variant="heading" style={{ flex: 1 }}>{cat.name}</AppText>
                <AppText money>
                  {formatMoney(spent)}
                  {cat.monthlyBudgetCents > 0 && <AppText muted money>{` / ${formatMoney(cat.monthlyBudgetCents)}`}</AppText>}
                </AppText>
              </Row>
              {cat.monthlyBudgetCents > 0 && (
                <>
                  <ProgressBar ratio={spent / cat.monthlyBudgetCents} light={light} />
                  <StatusPill light={light} text={LIGHT_TEXT[light]} />
                </>
              )}
            </Card>
          );
        })
      )}
      {totals && (totals.expenseCents > 0 || totals.incomeCents > 0) && <ExportMonth month={month} />}
    </Screen>
  );
};
