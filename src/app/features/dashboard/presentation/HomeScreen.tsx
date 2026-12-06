import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import type { FixedOccurrence } from '@/app/features/fixed-payments/domain/fixed-payment';
import type { PaymentMethod } from '@/app/features/movements/domain/movement';
import { BudgetBreakdown } from '@/app/features/budget/presentation/budget-breakdown';
import { EmptyState, Sheet } from '@/app/shared/presentation/components/feedback';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { AppText, Button, IconButton, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, fullDate } from '@/app/shared/presentation/format/format';
import { reportHomeReady } from '@/app/shared/presentation/perf';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { StreakCard, StreakRules } from '@/app/features/streaks/presentation/StreakCard';
import { MoneyCard, PaySheet, SalaryDueCard, TodayCard, UpcomingPayments } from './home-cards';

export const HomeScreen = () => {
  const userId = useUserId();
  const profile = useProfile();
  const { budget, fixedPayments, movements, savings, streaks } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [explaining, setExplaining] = useState(false);
  const [streakHelp, setStreakHelp] = useState(false);
  const [paying, setPaying] = useState<FixedOccurrence | null>(null);

  const { data, error } = useAsync(async () => {
    const [home, occurrences, payments, hasMovements] = await Promise.all([
      budget.home(userId, profile),
      fixedPayments.upcomingOccurrences(userId),
      fixedPayments.listFixedPayments(userId),
      movements.hasAny(userId),
    ]);
    const pending = occurrences.filter((o) => !o.paidDate && o.dueDate <= home.budget.windowEnd);
    return { home, pending, payments, hasMovements };
  }, [userId, profile]);
  // Aparte: cerrar meses pendientes de las rachas no debe retrasar el presupuesto de hoy.
  const { data: streak, error: streakError, reload: reloadStreak } = useAsync(() => streaks.summary(userId, profile), [userId, profile]);

  useEffect(() => {
    if (data) reportHomeReady();
  }, [data]);

  const run = async (action: () => Promise<unknown>, message: string, undo?: () => Promise<unknown>) => {
    try {
      await action();
      invalidate();
      showToast({
        message,
        ...(undo && {
          actionLabel: 'Deshacer',
          onAction: () => void undo().then(invalidate),
        }),
      });
    } catch (e) {
      showToast({ message: describeError(e) });
    }
  };

  if (error)
    return (
      <Screen>
        <AppText>{describeError(error)}</AppText>
      </Screen>
    );
  if (!data) return <Screen>{null}</Screen>;
  const { home } = data;

  const registerSalary = () => {
    if (!home.salaryDue) return;
    let createdId = 0;
    void run(
      async () => {
        createdId = (
          await movements.add(userId, {
            type: 'INGRESO',
            amountCents: home.salaryDue!.amountCents,
            date: home.today,
            categoryId: null,
            description: 'Sueldo',
            paymentMethod: 'DEBITO',
            necessity: null,
            notes: '',
            fixedOccurrenceId: null,
          })
        ).id;
      },
      'Sueldo registrado. Tu presupuesto lo incluirá desde mañana.',
      async () => movements.remove(userId, createdId),
    );
  };

  const pay = (amountCents: number, method: PaymentMethod) => {
    const occurrence = paying;
    const payment = data.payments.find((p) => p.id === occurrence?.fixedPaymentId);
    setPaying(null);
    if (!occurrence || !payment) return;
    void run(() => movements.payOccurrence(userId, occurrence, payment, amountCents, method), `Pago de ${occurrence.name} registrado.`);
  };

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <AppText variant="title" style={{ flex: 1 }}>
          Hoy, {fullDate(home.today)}
        </AppText>
        <IconButton icon="account-circle-outline" label="Perfil y ajustes" onPress={() => router.push('/perfil')} />
      </Row>
      <FirstTimeHint
        hintKey="inicio"
        text="Este es tu presupuesto de hoy. Registra cada gasto con el botón + de abajo; toca ? para ver cómo se calculó."
      />
      {home.salaryDue && <SalaryDueCard due={home.salaryDue} onRegister={registerSalary} />}
      <TodayCard data={home} onExplain={() => setExplaining(true)} />
      <Button label="¿Me alcanza?" icon="scale-balance" kind="secondary" onPress={() => router.push('/me-alcanza')} />
      <FirstTimeHint
        hintKey="rachas"
        text='Cada día que gastas dentro de tu presupuesto suma a tu racha. Si no gastas nada, toca "Hoy no gasté".'
      />
      {streakError ? (
        <Row>
          <AppText style={{ flex: 1 }}>No pudimos calcular tu racha.</AppText>
          <Button label="Reintentar" kind="ghost" onPress={reloadStreak} />
        </Row>
      ) : !streak ? (
        <AppText muted>Calculando tu racha…</AppText>
      ) : (
        <StreakCard
          summary={streak}
          onExplain={() => setStreakHelp(true)}
          onConfirmNoSpend={() =>
            void run(
              () => streaks.confirmNoSpendToday(userId),
              'Listo: hoy cuenta como día sin gastos.',
              () => streaks.undoConfirmToday(userId),
            )
          }
        />
      )}
      <UpcomingPayments items={data.pending} today={home.today} onPay={setPaying} />
      <MoneyCard
        data={home}
        onSetAside={(cents) =>
          void run(
            () => savings.setAside(userId, profile, cents),
            `Apartaste ${formatMoney(cents)} para tu ahorro.`,
            () => savings.withdraw(userId, cents),
          )
        }
      />
      {!data.hasMovements && (
        <EmptyState
          icon="gesture-tap-button"
          title="Registra tu primer gasto"
          body="Toca + abajo, escribe el monto y elige la categoría. Toma menos de 10 segundos."
          action={{
            label: 'Registrar ahora',
            onPress: () => router.push('/registrar'),
          }}
        />
      )}
      <Sheet visible={explaining} onClose={() => setExplaining(false)} title="¿Cómo se calculó?">
        <BudgetBreakdown budget={home.budget} />
      </Sheet>
      <Sheet visible={streakHelp} onClose={() => setStreakHelp(false)} title="¿Cómo funcionan las rachas?">
        <StreakRules />
      </Sheet>
      <PaySheet
        key={paying?.id ?? 0}
        occurrence={paying}
        payment={data.payments.find((p) => p.id === paying?.fixedPaymentId)}
        onClose={() => setPaying(null)}
        onPay={pay}
        onSettle={() => {
          const o = paying;
          setPaying(null);
          if (!o) return;
          void run(() => fixedPayments.markOccurrenceSettled(userId, o.id), `${o.name} marcado como pagado.`);
        }}
      />
    </Screen>
  );
};
