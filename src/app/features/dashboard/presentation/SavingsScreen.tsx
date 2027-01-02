import { router } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { accountLabel, AccountField } from '@/app/features/accounts/presentation/account-field';
import type { SavingsKind, SavingsOperation, SavingsPeriod } from '@/app/features/budget/domain/savings-history';
import { PlanForm, planText } from '@/app/features/budget/presentation/savings-plan';
import { savingsText } from '@/app/features/budget/presentation/savings-text';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import type { Cents } from '@/app/shared/domain/money';
import { newRequestId } from '@/app/shared/domain/request-id';
import { msg, t } from '@/app/shared/i18n';
import { AmountLine } from '@/app/shared/presentation/components/amount-line';
import { AmountSheet } from '@/app/shared/presentation/components/amount-sheet';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { BarChart, LegendDot } from '@/app/shared/presentation/components/charts';
import { BigAmount } from '@/app/shared/presentation/components/day-ring';
import { LoadError, ProgressBar, Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, type IconName, ListGroup, ListRow, Row, Screen, type Tone } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { formatMoney, formatPercent, longDate, monthTitle, shortMonth, together } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useRun } from './use-run';
import { useSavingsMoves } from './use-savings-moves';
import { WithdrawSheets } from './withdraw-sheets';

/** Meses que caben en el gráfico. Los anteriores están en la lista. */
const CHART_MONTHS = 6;

const KINDS: Record<SavingsKind, { text: string; icon: IconName; tone?: Tone }> = {
  META: { text: msg('De la meta del mes'), icon: 'piggy-bank-outline', tone: 'good' },
  MIXTO: { text: msg('Meta del mes y adicional'), icon: 'piggy-bank-outline', tone: 'good' },
  ADICIONAL: { text: msg('Aporte adicional'), icon: 'plus', tone: 'good' },
  RETIRO: { text: msg('Retiro'), icon: 'minus' },
};

const signed = (cents: Cents) => (cents > 0 ? `+ ${formatMoney(cents)}` : cents < 0 ? `- ${formatMoney(-cents)}` : formatMoney(0));

/** De dónde sale lo ahorrado en un mes, línea por línea. */
const PeriodLines = ({ p }: { p: SavingsPeriod }) => (
  <View>
    <AmountLine tight label={t('Ingresos del mes')} value={formatMoney(p.incomeCents)} />
    <AmountLine tight label={p.appliedBp === null ? t('Meta, monto fijo') : t('Meta, {percent} de tus ingresos', { percent: formatPercent(p.appliedBp) })} value={formatMoney(p.targetCents)} />
    <AmountLine tight label={t('Apartado para la meta')} value={formatMoney(p.plannedCents)} />
    <AmountLine tight label={t('Aportes adicionales')} value={formatMoney(p.extraCents)} />
    <AmountLine tight label={t('Retiros')} value={formatMoney(-p.withdrawnCents)} />
    <AmountLine strong label={t('Ahorro del mes')} value={formatMoney(p.netCents)} />
  </View>
);

const Chart = ({ periods }: { periods: SavingsPeriod[] }) => {
  const c = useTheme();
  const [view, setView] = useState<'MES' | 'TOTAL'>('MES');
  const shown = periods.slice(-CHART_MONTHS);
  const byMonth = view === 'MES';
  return (
    <View style={{ gap: space.md }}>
      <SegmentedControl
        value={view}
        onChange={setView}
        options={[
          { value: 'MES', label: t('Cada mes') },
          { value: 'TOTAL', label: t('Acumulado') },
        ]}
      />
      <Card>
        <BarChart
          key={view}
          height={160}
          data={shown.map((p) => ({
            label: shortMonth(p.month),
            current: Math.max(0, byMonth ? p.netCents : p.totalCents),
            previous: byMonth ? p.targetCents : undefined,
            description: byMonth
              ? t('{month}: ahorraste {saved}. Meta: {target}', { month: shortMonth(p.month), saved: formatMoney(p.netCents), target: formatMoney(p.targetCents) })
              : t('{month}: tenías {total}', { month: shortMonth(p.month), total: formatMoney(p.totalCents) }),
          }))}
        />
        <Row gap={space.lg} style={{ justifyContent: 'center', flexWrap: 'wrap', rowGap: space.xs }}>
          <LegendDot color={c.primary} label={byMonth ? t('Ahorrado') : t('Al terminar el mes')} />
          {byMonth && <LegendDot color={c.track} label={t('Meta')} />}
        </Row>
      </Card>
    </View>
  );
};

/** Todo el ahorro en un lugar: lo acumulado, este mes, el avance y cada operación. */
export const SavingsScreen = () => {
  const { width } = useWindowDimensions();
  const userId = useUserId();
  const profile = useProfile();
  const setProfile = useAppStore((s) => s.setProfile);
  const { accounts, budget, savings } = useContainer();
  const { run } = useRun();
  const [sheet, setSheet] = useState<'APORTE' | 'RETIRO' | 'TOTAL' | 'PLAN' | null>(null);
  const [account, setAccount] = useState<number | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const { data, error, reload } = useAsync(async () => {
    const today = budget.today();
    const [status, periods, spendable, names] = await Promise.all([budget.savingsStatus(userId, profile, today), budget.savingsHistory(userId, profile), savings.spendable(userId, profile), accounts.names(userId)]);
    return { today, status, periods, spendable, names, requestId: newRequestId() };
  }, [userId, profile]);
  const moves = useSavingsMoves(data?.requestId ?? '', formatMoney);
  const close = () => setSheet(null);

  if (!data)
    return (
      <Screen header={<BackHeader title={t('Mi ahorro')} />} edges={['top', 'bottom']}>
        {error ? <LoadError text={t('No pudimos cargar tu ahorro.')} onRetry={reload} /> : <Skeleton parts={['item', 'group']} />}
      </Screen>
    );
  const { today, status, periods, spendable, names } = data;
  /** Qué fue, de qué cuenta si hay más de una, y cuándo. */
  const detailOf = (o: SavingsOperation) =>
    [o.goalName && t(KINDS[o.kind].text), o.auto && t('Se apartó solo'), names.size > 1 && accountLabel(names.get(o.accountId) ?? ''), longDate(o.date, today, 'short')].filter(Boolean).join(', ');
  const current = periods[periods.length - 1];
  const open = periods.find((p) => p.month === month);
  const total = profile.savingsTotalCents;
  const saveTotal = (cents: Cents | null) => {
    close();
    void run(async () => setProfile(await budget.setSavingsTotal(userId, profile, cents)), cents === null ? t('Objetivo quitado') : t('Objetivo guardado'));
  };
  const goal = savingsText(profile, monthOf(today));
  return (
    <Screen header={<BackHeader title={t('Mi ahorro')} />} edges={['top', 'bottom']}>
      <View style={{ gap: space.sm, paddingVertical: space.sm }}>
        <AppText muted style={{ textAlign: 'center' }}>
          {t('Ahorro acumulado')}
        </AppText>
        <BigAmount text={formatMoney(status.totalSavedCents)} width={width - 2 * space.page} />
        {total !== undefined && (
          <>
            <ProgressBar ratio={Math.max(0, status.totalSavedCents) / total} />
            <AppText variant="note" muted money style={{ textAlign: 'center' }}>
              {together(
                status.totalSavedCents >= total
                  ? t('Llegaste a tu objetivo de {total}', { total: formatMoney(total) })
                  : t('Te faltan {left} para tu objetivo de {total}', { left: formatMoney(total - status.totalSavedCents), total: formatMoney(total) }),
              )}
            </AppText>
          </>
        )}
      </View>

      <Card style={{ gap: space.md }}>
        <AppText variant="heading" accessibilityRole="header">
          {t('Este mes')}
        </AppText>
        {status.monthTargetCents > 0 && (
          <View style={{ gap: space.sm }}>
            <ProgressBar ratio={status.setAsideThisMonthCents / status.monthTargetCents} />
            <AppText variant="note" muted money>
              {t('{saved} de {target}', { saved: formatMoney(status.setAsideThisMonthCents), target: formatMoney(status.monthTargetCents) })}
            </AppText>
          </View>
        )}
        <PeriodLines p={current} />
        {status.pendingNowCents > 0 && (
          <View style={{ gap: space.xs }}>
            <SaveButton label={t('Apartar {amount}', { amount: formatMoney(status.pendingNowCents) })} savedLabel={t('Apartado')} icon="piggy-bank-outline" save={() => moves.setAside(status.pendingNowCents)} />
            <AppText variant="note" muted money style={{ textAlign: 'center' }}>
              {together(t('Ya está reservado. Al apartarlo tendrás {total}', { total: formatMoney(status.totalSavedCents + status.pendingNowCents) }))}
            </AppText>
          </View>
        )}
        <Row gap={space.sm}>
          <View style={{ flex: 1 }}>
            <Button kind="secondary" label={t('Aportar')} disabled={spendable <= 0} onPress={() => setSheet('APORTE')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button kind="secondary" label={t('Retirar')} disabled={status.generalCents <= 0} onPress={() => setSheet('RETIRO')} />
          </View>
        </Row>
      </Card>

      <ListGroup>
        <ListRow icon="target" title={t('Meta del mes')} detail={goal.detail} value={profile.fixedIncome ? formatMoney(status.monthTargetCents) : goal.value} onPress={() => router.push('/meta-ahorro')} />
        <ListRow icon="calendar-sync-outline" title={t('Cuándo se aparta')} detail={planText(profile)} onPress={() => setSheet('PLAN')} />
        <ListRow icon="flag-outline" title={t('Objetivo total')} detail={total === undefined ? t('Cuánto quieres llegar a tener') : undefined} value={total === undefined ? t('Poner') : formatMoney(total)} onPress={() => setSheet('TOTAL')} />
      </ListGroup>

      {periods.length > 1 && <Chart periods={periods} />}

      <ListGroup title={t('Mes a mes')}>
        {[...periods].reverse().map((p) => (
          <ListRow
            key={p.month}
            title={monthTitle(p.month, monthOf(today))}
            detail={p === current ? t('Vas en {total}', { total: formatMoney(p.totalCents) }) : t('Terminó en {total}', { total: formatMoney(p.totalCents) })}
            value={signed(p.netCents)}
            onPress={() => setMonth(p.month)}
          />
        ))}
      </ListGroup>

      <Sheet visible={open !== undefined} title={open ? monthTitle(open.month, monthOf(today)) : ''} onClose={() => setMonth(null)}>
        {open && (
          <>
            <PeriodLines p={open} />
            <ListGroup title={t('Operaciones')}>
              {open.operations.length === 0 ? (
                <ListRow title={t('No apartaste ni retiraste nada')} />
              ) : (
                open.operations.map((o) => (
                  <ListRow
                    key={o.id}
                    icon={KINDS[o.kind].icon}
                    tone={KINDS[o.kind].tone}
                    title={o.goalName ?? t(KINDS[o.kind].text)}
                    detail={detailOf(o)}
                    value={signed(o.amountCents)}
                  />
                ))
              )}
            </ListGroup>
          </>
        )}
      </Sheet>
      <AmountSheet
        visible={sheet === 'APORTE'}
        title={t('¿Cuánto quieres apartar?')}
        value={null}
        max={Math.max(1, spendable)}
        onClose={close}
        onPick={(cents) => {
          close();
          void moves.setAside(cents, account);
        }}
        extra={<AccountField title={t('Está en')} value={account} onChange={setAccount} />}
      />
      <AmountSheet visible={sheet === 'TOTAL'} title={t('¿Cuánto quieres llegar a tener?')} value={total ?? null} onClose={close} onPick={saveTotal} onEmpty={total === undefined ? undefined : () => saveTotal(null)} />
      <Sheet visible={sheet === 'PLAN'} title={t('Cuándo se aparta')} onClose={close}>
        <PlanForm value={profile.savingsPlan} today={today} onSave={async (plan) => setProfile(await budget.setSavingsPlan(userId, profile, plan))} onDone={close} />
      </Sheet>
      <WithdrawSheets savings={status} open={sheet === 'RETIRO'} onClose={close} onWithdraw={moves.withdraw} />
    </Screen>
  );
};
