import { useState } from 'react';
import { PROTECTORS_PER_MONTH } from '@/app/features/streaks/domain/daily-streak';
import { firstMonthForMonthlyStreak, type MonthOutcome } from '@/app/features/streaks/domain/monthly-streak';
import { streakWeek, weekShown } from '@/app/features/streaks/domain/streak-week';
import { MonthCard } from '@/app/features/streaks/presentation/month-card';
import { StreakCalendar, StreakLegend, StreakRules } from '@/app/features/streaks/presentation/streak-calendar';
import { WeekCard } from '@/app/features/streaks/presentation/week-card';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { addMonths, monthOf } from '@/app/shared/domain/calendar';
import { newRequestId } from '@/app/shared/domain/request-id';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { LoadError, Sheet } from '@/app/shared/presentation/components/feedback';
import { MonthPicker } from '@/app/shared/presentation/components/month-picker';
import { AppText, Button, Card, Icon, IconButton, ListGroup, ListRow, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { monthLabel, monthNames } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useNoSpend } from './use-no-spend';

const MONTH_TEXT: Record<MonthOutcome, string> = {
  CUMPLIDO: msg('{month}: meta cumplida'),
  NO_CUMPLIDO: msg('{month}: meta no cumplida'),
  SIN_INGRESOS: msg('{month}: sin ingresos'),
};

export const StreaksScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const profile = useProfile();
  const { budget, savings, streaks } = useContainer();
  const streak = useAppStore((s) => s.streak);
  const failed = useAppStore((s) => s.streakFailed);
  const invalidate = useAppStore((s) => s.invalidate);
  const confirmNoSpend = useNoSpend();
  const current = monthOf(useToday());
  const [month, setMonth] = useState(current);
  const [rules, setRules] = useState(false);
  const [monthError, setMonthError] = useState<string | null>(null);
  const [requestId] = useState(newRequestId);
  const { data: home, error: homeError } = useAsync(() => budget.home(userId, profile), [userId, profile]);
  const { data: past } = useAsync(
    async () => ({ month, days: month === current ? [] : await streaks.monthDays(userId, profile, month) }),
    [userId, profile, month],
  );

  // La semana puede empezar en el mes anterior, que el resumen no trae.
  const weekMonth = monthOf(weekShown(useToday(), profile.openingDate).from);
  const { data: before } = useAsync(async () => (weekMonth === current ? [] : streaks.monthDays(userId, profile, weekMonth)), [userId, profile, weekMonth, current]);

  const header = (
    <BackHeader title={t('Racha')} right={<IconButton icon="help-circle-outline" label={t('Cómo funcionan las rachas')} onPress={() => setRules(true)} />} />
  );
  if (!streak)
    return (
      <Screen header={header}>
        {failed ? <LoadError text={t('No pudimos calcular tu racha.')} onRetry={invalidate} /> : <Skeleton parts={['flame', 'flame']} />}
      </Screen>
    );
  const { monthly } = streak;
  const last = monthly.lastMonth && monthly.lastOutcome ? t(MONTH_TEXT[monthly.lastOutcome], { month: monthLabel(monthly.lastMonth) }) : t('Suma cuando cierras un mes con tu meta');

  return (
    <Screen header={header} edges={['top', 'bottom']}>
      <WeekCard
        current={streak.current}
        best={streak.best}
        today={streak.today}
        confirmed={streak.todayConfirmed}
        week={streakWeek(streak.today, profile.openingDate, [...(before ?? []), ...streak.thisMonth])}
      />
      {streak.todayConfirmed ? (
        <Row gap={space.sm} style={{ justifyContent: 'center' }}>
          <Icon name="check-circle" size={22} color={c.good} />
          <AppText variant="row">{t('Hoy sin gastos')}</AppText>
        </Row>
      ) : (
        streak.canConfirmToday && <Button label={t('Hoy no gasté')} icon="check" onPress={() => void confirmNoSpend()} />
      )}

      {!home && !homeError && <Skeleton parts={['flame']} />}
      {home && (
        <MonthCard
          userId={userId}
          month={current}
          first={firstMonthForMonthlyStreak(profile.openingDate)}
          incomeCents={home.savings.incomeThisMonthCents}
          savedCents={home.savings.grewThisMonthCents}
          targetCents={home.savings.monthTargetCents}
          counted={home.savings.countedCents > 0}
          streak={monthly.current}
          last={last}
          completing={
            streak.completing
              ? {
                  ...streak.completing,
                  onSave: async () => {
                    setMonthError(null);
                    await savings.setAsideForLastMonth(userId, profile, streak.completing!.missingCents, requestId);
                    invalidate();
                  },
                  onError: (e) => setMonthError(describeError(e)),
                  error: monthError,
                }
              : undefined
          }
        />
      )}

      <Card style={{ padding: space.md, gap: space.xs }}>
        <MonthPicker month={month} current={current} onChange={setMonth} />
        <StreakCalendar month={month} today={streak.today} days={month === current ? streak.thisMonth : past?.month === month ? past.days : []} />
        <StreakLegend />
      </Card>

      <ListGroup>
        <ListRow
          icon="shield-check-outline"
          title={t('Protectores')}
          detail={
            streak.protectorsLeft < PROTECTORS_PER_MONTH
              ? t('Vuelven en {month}', { month: monthNames()[Number(addMonths(current, 1).slice(5)) - 1] })
              : t('Cada uno salva un día en que te pasas')
          }
          value={t('{n} de {total}', { n: streak.protectorsLeft, total: PROTECTORS_PER_MONTH })}
        />
      </ListGroup>

      <Sheet visible={rules} onClose={() => setRules(false)} title={t('Cómo funcionan las rachas')}>
        <StreakRules />
      </Sheet>
    </Screen>
  );
};
