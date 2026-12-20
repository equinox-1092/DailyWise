import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { BudgetBreakdown } from '@/app/features/budget/presentation/budget-breakdown';
import type { FixedOccurrence } from '@/app/features/fixed-payments/domain/fixed-payment';
import { MovementRow } from '@/app/features/movements/presentation/MovementRow';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { FirstTimeHint, TabHeader } from '@/app/main/session/shell-ui';
import { monthOf } from '@/app/shared/domain/calendar';
import { newRequestId } from '@/app/shared/domain/request-id';
import { t } from '@/app/shared/i18n';
import { EmptyState, LoadError, Sheet, Skeleton } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Screen, SectionTitle, TextLink } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, monthLabel } from '@/app/shared/presentation/format/format';
import { reportHomeReady } from '@/app/shared/presentation/perf';
import { space } from '@/app/shared/presentation/theme/tokens';
import { MoneyCard, PaySheet, SalaryDueCard, StreakTiles, TodayCard, UpcomingPayments } from './home-cards';
import { useNoSpend } from './use-no-spend';

/** Cuántos gastos de hoy se ven aquí; el resto, en Movimientos. */
const TODAY_ROWS = 4;

export const HomeScreen = () => {
  const userId = useUserId();
  const profile = useProfile();
  const { budget, categoryCatalog, fixedPayments, movements, savings } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const streak = useAppStore((s) => s.streak);
  const streakFailed = useAppStore((s) => s.streakFailed);
  const confirmNoSpend = useNoSpend();
  const [explaining, setExplaining] = useState(false);
  const [paying, setPaying] = useState<FixedOccurrence | null>(null);

  const { data, error, reload } = useAsync(async () => {
    const today = budget.today();
    const [home, occurrences, payments, hasMovements, page, categories] = await Promise.all([
      budget.home(userId, profile),
      fixedPayments.upcomingOccurrences(userId),
      fixedPayments.listFixedPayments(userId),
      movements.hasAny(userId),
      movements.page(userId, { month: monthOf(today), type: 'GASTO', limit: TODAY_ROWS }),
      categoryCatalog.listCategories(userId, true),
    ]);
    return {
      home,
      // Clave nueva con cada recarga: un segundo toque sobre datos viejos no registra dos veces.
      requestId: newRequestId(),
      pending: occurrences.filter((o) => !o.paidDate && o.dueDate <= home.budget.windowEnd),
      payments,
      hasMovements,
      todayExpenses: page.items.filter((m) => m.date === today),
      categories: new Map(categories.map((x) => [x.id, x])),
    };
  }, [userId, profile]);

  useEffect(() => {
    if (data) reportHomeReady();
  }, [data]);

  const run = async (action: () => Promise<unknown>, message: string, undo?: () => Promise<unknown>) => {
    try {
      await action();
      invalidate();
      showToast({ message, ...(undo && { actionLabel: t('Deshacer'), onAction: () => void undo().then(invalidate) }) });
      return true;
    } catch (e) {
      showToast({ message: describeError(e) });
      return false;
    }
  };

  const header = <TabHeader title="DailyWise" />;
  if (!data)
    return (
      <Screen header={header} fab>
        {error ? (
          <LoadError text={t('No pudimos cargar tu día.')} onRetry={reload} />
        ) : (
          <>
            <Skeleton height={300} />
            <Skeleton height={130} />
            <Skeleton height={66} />
          </>
        )}
      </Screen>
    );
  const { home } = data;

  const registerSalary = async () => {
    if (!home.salaryDue) return false;
    let createdId = 0;
    return run(
      async () => {
        createdId = (
          await movements.add(userId, {
            type: 'INGRESO',
            amountCents: home.salaryDue!.amountCents,
            date: home.today,
            categoryId: null,
            description: t('Sueldo'),
            paymentMethod: 'DEBITO',
            necessity: null,
            notes: '',
            fixedOccurrenceId: null,
          }, data.requestId)
        ).id;
      },
      t('Sueldo registrado. Cuenta desde mañana.'),
      async () => movements.remove(userId, createdId),
    );
  };

  return (
    <Screen header={header} fab>
      <FirstTimeHint hintKey="inicio" text={t('Esto puedes gastar hoy. Registra cada gasto con +.')} />
      {home.salaryDue && <SalaryDueCard due={home.salaryDue} onRegister={registerSalary} />}
      <TodayCard data={home} onExplain={() => setExplaining(true)} />

      <View style={{ gap: space.md }}>
        <SectionTitle title={t('Racha activa')} right={<TextLink label={monthLabel(monthOf(home.today)).split(' ')[0]} onPress={() => router.push('/rachas')} />} />
        {streak ? (
          <StreakTiles streak={streak} />
        ) : streakFailed ? (
          <LoadError text={t('No pudimos calcular tu racha.')} onRetry={invalidate} />
        ) : (
          <Skeleton height={130} />
        )}
      </View>

      {data.hasMovements ? (
        <View style={{ gap: space.md }}>
          <SectionTitle title={t('Gastos de hoy')} right={<TextLink label={t('Ver todo')} onPress={() => router.navigate('/movimientos')} />} />
          {data.todayExpenses.length === 0 ? (
            <Card>
              <AppText muted>{streak?.todayConfirmed ? t('Hoy quedó marcado sin gastos.') : t('Aún no registras gastos hoy.')}</AppText>
              {streak?.canConfirmToday && <Button label={t('Hoy no gasté')} icon="check-circle-outline" kind="secondary" onPress={() => void confirmNoSpend()} />}
            </Card>
          ) : (
            <View style={{ gap: space.sm }}>
              {data.todayExpenses.map((m) => (
                <MovementRow key={m.id} movement={m} category={data.categories.get(m.categoryId ?? -1)} onPress={(id) => router.push(`/registrar?id=${id}`)} />
              ))}
            </View>
          )}
        </View>
      ) : (
        <EmptyState
          icon="gesture-tap-button"
          title={t('Registra tu primer gasto')}
          body={t('Toca + y escribe el monto.')}
          action={{ label: t('Registrar ahora'), onPress: () => router.push('/registrar') }}
        />
      )}

      {data.pending.length > 0 && (
        <View style={{ gap: space.md }}>
          <SectionTitle title={t('Por pagar')} right={<TextLink label={t('Ver todo')} onPress={() => router.push('/pagos-fijos')} />} />
          <UpcomingPayments items={data.pending} today={home.today} onPay={setPaying} />
        </View>
      )}

      <View style={{ gap: space.md }}>
        <SectionTitle title={t('Tu dinero')} />
        <MoneyCard
          data={home}
          onSetAside={(cents) =>
            run(
              () => savings.setAside(userId, profile, cents, data.requestId),
              t('Apartaste {amount}.', { amount: formatMoney(cents) }),
              () => savings.withdraw(userId, cents),
            )
          }
        />
      </View>

      <Sheet visible={explaining} onClose={() => setExplaining(false)} title={t('Cómo se calcula')}>
        <BudgetBreakdown budget={home.budget} />
      </Sheet>
      <PaySheet
        occurrence={paying}
        payment={data.payments.find((p) => p.id === paying?.fixedPaymentId)}
        onClose={() => setPaying(null)}
        onPay={async (o, p, cents, method) => {
          await movements.payOccurrence(userId, o, p, cents, method);
          invalidate();
        }}
        onSettle={(o) => {
          setPaying(null);
          void run(() => fixedPayments.markOccurrenceSettled(userId, o.id), t('{name}: marcado como pagado.', { name: o.name }));
        }}
      />
    </Screen>
  );
};
