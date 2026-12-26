import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { BudgetBreakdown } from '@/app/features/budget/presentation/budget-breakdown';
import { PendingBanner } from '@/app/features/detections/presentation/PendingBanner';
import type { FixedOccurrence } from '@/app/features/fixed-payments/domain/fixed-payment';
import { MovementRow } from '@/app/features/movements/presentation/MovementRow';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { FirstTimeHint, TabHeader } from '@/app/main/session/shell-ui';
import { monthOf } from '@/app/shared/domain/calendar';
import { newRequestId } from '@/app/shared/domain/request-id';
import { t } from '@/app/shared/i18n';
import { EmptyState, LoadError, Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Screen, SectionTitle, TextLink } from '@/app/shared/presentation/components/primitives';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { reportHomeReady } from '@/app/shared/presentation/perf';
import { space } from '@/app/shared/presentation/theme/tokens';
import { MoneyCard, PaySheet, RobotCard, SalaryDueCard, StreakTiles, TodayCard, UpcomingPayments } from './home-cards';
import { homeReaction } from './robot-mood';
import { useNoSpend } from './use-no-spend';

/** Cuántos gastos de hoy se ven aquí; el resto, en Movimientos. */
const TODAY_ROWS = 4;

export const HomeScreen = () => {
  const userId = useUserId();
  const profile = useProfile();
  const { budget, categoryCatalog, dues, fixedPayments, movements, savings } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const streak = useAppStore((s) => s.streak);
  const streakFailed = useAppStore((s) => s.streakFailed);
  const confirmNoSpend = useNoSpend();
  const [explaining, setExplaining] = useState(false);
  const [picked, setPicked] = useState<FixedOccurrence | null>(null);
  // pagar: viene de un aviso de pago fijo y abre su hoja de pago.
  const { pagar } = useLocalSearchParams<{ pagar?: string }>();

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
    const owed = (await dues(userId, home.budget.windowEnd)).filter((d) => d.kind !== 'ME_DEBEN');
    return {
      home,
      owed,
      // Clave nueva con cada recarga: un segundo toque sobre datos viejos no registra dos veces.
      requestId: newRequestId(),
      pending: occurrences.filter((o) => !o.paidDate && o.dueDate <= home.budget.windowEnd),
      occurrences,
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
      showToast({ message, ...(undo && { actionLabel: t('Deshacer'), onAction: () => undo().then(invalidate) }) });
      return true;
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
      return false;
    }
  };

  const header = <TabHeader title="DailyWise" bell />;
  if (!data)
    return (
      <Screen header={header} fab="bar">
        {error ? (
          <LoadError text={t('No pudimos cargar tu día.')} onRetry={reload} />
        ) : (
          <Skeleton parts={['robot', 'today', 'title', 'tiles']} />
        )}
      </Screen>
    );
  const { home } = data;
  const paying = picked ?? data.occurrences.find((o) => String(o.id) === pagar && !o.paidDate) ?? null;
  const reaction = homeReaction(home, {
    overdue: [...data.pending, ...data.owed].filter((d) => d.dueDate < home.today).length,
    hasMovements: data.hasMovements,
    noSpendToday: streak?.todayConfirmed ?? false,
    firstMonth: monthOf(profile.openingDate) === monthOf(home.today),
  });
  const closePay = () => {
    setPicked(null);
    if (pagar) router.setParams({ pagar: undefined });
  };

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
    <Screen header={header} fab="bar">
      <FirstTimeHint hintKey="inicio" text={t('Esto puedes gastar hoy. Baja con cada gasto que registras.')} />
      {home.salaryDue && <SalaryDueCard due={home.salaryDue} onRegister={registerSalary} />}
      <RobotCard {...reaction} />
      <TodayCard data={home} onExplain={() => setExplaining(true)} />
      <PendingBanner />

      <View style={{ gap: space.md }}>
        <SectionTitle title={t('Rachas')} right={<TextLink label={t('Ver calendario')} onPress={() => router.push('/rachas')} />} />
        {streak ? (
          <StreakTiles streak={streak} />
        ) : streakFailed ? (
          <LoadError text={t('No pudimos calcular tu racha.')} onRetry={invalidate} />
        ) : (
          <Skeleton parts={['tiles']} />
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
          body={t('Solo escribe el monto y guarda.')}
          action={{ label: t('Registrar ahora'), onPress: () => router.push('/registrar') }}
        />
      )}

      {data.pending.length + data.owed.length > 0 && (
        <View style={{ gap: space.md }}>
          <SectionTitle title={t('Por pagar')} right={data.pending.length > 0 && <TextLink label={t('Ver todo')} onPress={() => router.push('/pagos-fijos')} />} />
          <UpcomingPayments items={data.pending} dues={data.owed} today={home.today} onPay={setPicked} />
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
        onClose={closePay}
        onPay={async (o, p, cents, method, cardId) => {
          await movements.payOccurrence(userId, o, p, cents, method, cardId);
          invalidate();
        }}
        onSettle={(o) => {
          closePay();
          void run(() => fixedPayments.markOccurrenceSettled(userId, o.id), t('{name}: marcado como pagado.', { name: o.name }));
        }}
      />
    </Screen>
  );
};
