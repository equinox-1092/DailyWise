import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { BreakdownSheet } from '@/app/features/budget/presentation/budget-breakdown';
import type { FixedOccurrence } from '@/app/features/fixed-payments/domain/fixed-payment';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import { newRequestId } from '@/app/shared/domain/request-id';
import { t } from '@/app/shared/i18n';
import { LoadError } from '@/app/shared/presentation/components/feedback';
import { ListGroup, SmallButton, TextLink, useTabBarSpace } from '@/app/shared/presentation/components/primitives';
import type { RobotMood } from '@/app/shared/presentation/components/robot';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { longDate } from '@/app/shared/presentation/format/format';
import { reportHomeReady } from '@/app/shared/presentation/perf';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useHomeMoney } from './hidden-amounts';
import { HomeRow, PaySheet, RobotBanner, SavingsCard, TodayExpenses, UpcomingPayments } from './home-cards';
import { CompactBar, HomeActions, HomeScene, OVERLAP, SceneStatusBar } from './home-scene';
import { homeReaction } from './robot-mood';
import { useNoSpend } from './use-no-spend';

/** Cuántos gastos de hoy se ven aquí; el resto, en Movimientos. */
const TODAY_ROWS = 4;
/** Con estos ánimos el robot avisa de algo. */
const WORRIED: RobotMood[] = ['desesperado', 'triste', 'duda'];

export const HomeScreen = () => {
  const userId = useUserId();
  const profile = useProfile();
  const { budget, categoryCatalog, detections, dues, fixedPayments, movements, savings } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const streak = useAppStore((s) => s.streak);
  const confirmNoSpend = useNoSpend();
  const c = useTheme();
  const { money, say } = useHomeMoney();
  const bottom = useTabBarSpace(false);
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => y.set(e.contentOffset.y));
  const [explaining, setExplaining] = useState(false);
  const [picked, setPicked] = useState<FixedOccurrence | null>(null);
  // pagar: viene de un aviso de pago fijo y abre su hoja de pago.
  const { pagar } = useLocalSearchParams<{ pagar?: string }>();

  const { data, error, reload } = useAsync(async () => {
    const today = budget.today();
    const [home, occurrences, payments, hasMovements, page, categories, detected] = await Promise.all([
      budget.home(userId, profile),
      fixedPayments.upcomingOccurrences(userId),
      fixedPayments.listFixedPayments(userId),
      movements.hasAny(userId),
      movements.page(userId, { month: monthOf(today), type: 'GASTO', limit: TODAY_ROWS }),
      categoryCatalog.listCategories(userId, true),
      detections.summary(userId),
    ]);
    const owed = (await dues(userId, home.budget.windowEnd)).filter((d) => d.kind !== 'ME_DEBEN');
    return {
      home,
      owed,
      detected,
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

  if (!data)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <SceneStatusBar />
        <HomeScene data={undefined} onExplain={() => undefined} />
        <View style={st.body}>
          <HomeActions />
          {error ? <LoadError text={t('No pudimos cargar tu día.')} onRetry={reload} /> : <Skeleton parts={['item', 'group']} />}
        </View>
      </View>
    );
  const { home } = data;
  const paying = picked ?? data.occurrences.find((o) => String(o.id) === pagar && !o.paidDate) ?? null;
  const reaction = homeReaction(home, {
    overdue: [...data.pending, ...data.owed].filter((d) => d.dueDate < home.today).length,
    hasMovements: data.hasMovements,
    noSpendToday: streak?.todayConfirmed ?? false,
    firstMonth: monthOf(profile.openingDate) === monthOf(home.today),
    money,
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

  const { salaryDue } = home;
  const salary = salaryDue && {
    text: t('¿Ya cobraste?'),
    detail: t('{amount}, el {date}', { amount: money(salaryDue.amountCents), date: longDate(salaryDue.date, home.today, 'short') }),
    label: t('Sí, registrar'),
    spoken: t('Registrar {amount}', { amount: say(salaryDue.amountCents) }),
    onPress: () => void registerSalary(),
  };
  // El sueldo toma el lugar del mensaje del robot solo si ese mensaje no avisa de nada.
  const asks = salary && !WORRIED.includes(reaction.mood) ? salary : null;
  const todo = [
    salary && !asks && (
      <HomeRow key="sueldo" icon="cash-plus" title={salary.text} detail={salary.detail} right={<SmallButton label={salary.label} accessibilityLabel={salary.spoken} kind="soft" onPress={salary.onPress} />} />
    ),
    data.detected.count > 0 && (
      <HomeRow
        key="detectados"
        icon="cellphone-check"
        title={data.detected.count === 1 ? t('1 pago por confirmar') : t('{n} pagos por confirmar', { n: data.detected.count })}
        detail={money(data.detected.totalCents)}
        right={
          <SmallButton
            label={t('Revisar')}
            accessibilityLabel={t('Revisar pendientes')}
            kind="soft"
            onPress={() => router.navigate({ pathname: '/movimientos', params: { pendientes: String(Date.now()) } })}
          />
        }
      />
    ),
    data.hasMovements && streak?.canConfirmToday && !streak.todayConfirmed && (
      <HomeRow
        key="sin-gastos"
        icon="check-circle-outline"
        title={t('¿Hoy no gastaste?')}
        detail={t('Cuida tu racha')}
        right={<SmallButton label={t('No gasté')} kind="soft" onPress={() => void confirmNoSpend()} />}
      />
    ),
  ].filter(Boolean);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <SceneStatusBar />
      <Animated.ScrollView onScroll={onScroll} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottom }}>
        <HomeScene data={home} onExplain={() => setExplaining(true)} />
        <View style={st.body}>
          <HomeActions />
          {asks ? <RobotBanner mood="saluda" text={asks.text} detail={asks.detail} action={asks} /> : <RobotBanner {...reaction} />}
          {todo.length > 0 && <ListGroup>{todo}</ListGroup>}
          {data.todayExpenses.length > 0 && (
            <TodayExpenses items={data.todayExpenses} categories={data.categories} onAll={() => router.navigate('/movimientos')} onOpen={(id) => router.push(`/registrar?id=${id}`)} />
          )}
          {data.pending.length + data.owed.length > 0 && (
            <UpcomingPayments
              items={data.pending}
              dues={data.owed}
              today={home.today}
              onPay={setPicked}
              right={data.pending.length > 0 && <TextLink label={t('Ver todo')} onPress={() => router.push('/pagos-fijos')} />}
            />
          )}
          <SavingsCard
            data={home}
            onSetAside={(cents) =>
              run(
                () => savings.setAside(userId, profile, cents, data.requestId),
                t('Apartaste {amount}.', { amount: money(cents) }),
                () => savings.withdraw(userId, cents),
              )
            }
            onWithdraw={(cents) =>
              run(
                () => savings.withdraw(userId, cents),
                t('Retiraste {amount}.', { amount: money(cents) }),
                () => savings.setAside(userId, profile, cents),
              )
            }
          />
        </View>
      </Animated.ScrollView>
      <CompactBar y={y} data={home} />

      <BreakdownSheet budget={home.budget} savedCents={home.savings.savedBeforeTodayCents} visible={explaining} onClose={() => setExplaining(false)} />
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
    </View>
  );
};

const st = StyleSheet.create({ body: { marginTop: -OVERLAP, paddingHorizontal: space.page, gap: space.lg } });
