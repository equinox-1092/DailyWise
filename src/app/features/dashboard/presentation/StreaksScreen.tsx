import { useState } from 'react';
import { View } from 'react-native';
import { PROTECTORS_PER_MONTH } from '@/app/features/streaks/domain/daily-streak';
import type { MonthOutcome } from '@/app/features/streaks/domain/monthly-streak';
import { StreakCalendar, StreakLegend, StreakRules } from '@/app/features/streaks/presentation/streak-calendar';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { addMonths, monthOf } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { StreakClip } from '@/app/shared/presentation/components/celebration';
import { LoadError, Sheet } from '@/app/shared/presentation/components/feedback';
import { MonthPicker } from '@/app/shared/presentation/components/month-picker';
import { AppText, Button, Card, Icon, IconButton, ListGroup, ListRow, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { daysText, formatMoney, monthLabel, monthNames, plural } from '@/app/shared/presentation/format/format';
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
  const { budget, streaks } = useContainer();
  const streak = useAppStore((s) => s.streak);
  const failed = useAppStore((s) => s.streakFailed);
  const invalidate = useAppStore((s) => s.invalidate);
  const confirmNoSpend = useNoSpend();
  const current = monthOf(useToday());
  const [month, setMonth] = useState(current);
  const [rules, setRules] = useState(false);
  const { data: home } = useAsync(() => budget.home(userId, profile), [userId, profile]);
  const { data: past } = useAsync(
    async () => ({ month, days: month === current ? [] : await streaks.monthDays(userId, profile, month) }),
    [userId, profile, month],
  );

  const header = (
    <BackHeader title={t('Racha')} right={<IconButton icon="help-circle-outline" label={t('Cómo funcionan las rachas')} onPress={() => setRules(true)} />} />
  );
  if (!streak)
    return (
      <Screen header={header}>
        {failed ? <LoadError text={t('No pudimos calcular tu racha.')} onRetry={invalidate} /> : <Skeleton parts={['flame', 'group']} />}
      </Screen>
    );
  const { monthly } = streak;
  const target = home?.savings.monthTargetCents ?? 0;
  const saved = home?.savings.setAsideThisMonthCents ?? 0;

  const toBest = streak.best - streak.current + 1;
  const goal = target > 0 && t('Este mes, {saved} de {target}', { saved: formatMoney(saved), target: formatMoney(target) });
  const last = monthly.lastMonth && monthly.lastOutcome ? t(MONTH_TEXT[monthly.lastOutcome], { month: monthLabel(monthly.lastMonth) }) : t('Suma cuando cierras un mes con tu meta');

  return (
    <Screen header={header} edges={['top', 'bottom']}>
      <View style={{ alignItems: 'center', gap: space.xs }}>
        <StreakClip height={148} still={streak.current === 0} />
        <AppText variant="display" accessibilityRole="header">
          {daysText(streak.current)}
        </AppText>
        <AppText muted style={{ textAlign: 'center' }}>
          {streak.best === 0
            ? t('Hoy se suma al terminar el día, si no pasas tu límite')
            : toBest > 1
              ? t('Te faltan {n} para superar tu mejor racha', { n: toBest })
              : t('Es tu mejor racha')}
        </AppText>
      </View>
      {streak.todayConfirmed ? (
        <Row gap={space.sm} style={{ justifyContent: 'center' }}>
          <Icon name="check-circle" size={22} color={c.good} />
          <AppText variant="row">{t('Hoy sin gastos')}</AppText>
        </Row>
      ) : (
        streak.canConfirmToday && <Button label={t('Hoy no gasté')} icon="check" onPress={() => void confirmNoSpend()} />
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
        <ListRow icon="calendar-blank-outline" title={t('Racha mensual')} detail={[goal, last].filter(Boolean).join('\n')} value={plural(monthly.current, t('mes'), t('meses'))} />
      </ListGroup>

      <Sheet visible={rules} onClose={() => setRules(false)} title={t('Cómo funcionan las rachas')}>
        <StreakRules />
      </Sheet>
    </Screen>
  );
};
