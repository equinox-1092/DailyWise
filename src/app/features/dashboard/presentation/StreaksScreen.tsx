import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { PROTECTORS_PER_MONTH } from '@/app/features/streaks/domain/daily-streak';
import type { MonthOutcome } from '@/app/features/streaks/domain/monthly-streak';
import { StreakCalendar, StreakLegend, StreakRules } from '@/app/features/streaks/presentation/streak-calendar';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { Loading } from '@/app/shared/presentation/components/brand-motion';
import { LoadError, Pill, ProgressBar, Sheet } from '@/app/shared/presentation/components/feedback';
import { MonthPicker } from '@/app/shared/presentation/components/month-picker';
import { AppText, Button, Card, Icon, IconButton, IconTile, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { daysText, formatMoney, monthLabel, plural } from '@/app/shared/presentation/format/format';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useNoSpend } from './use-no-spend';

const MONTH_TEXT: Record<MonthOutcome, string> = {
  CUMPLIDO: msg('{month}: meta cumplida'),
  NO_CUMPLIDO: msg('{month}: meta no cumplida'),
  SIN_INGRESOS: msg('{month}: sin ingresos'),
};

/** La llama se enciende al entrar: crece desde casi su tamaño, una vez. */
const Flame = () => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const p = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (!reduce) p.set(withSpring(1, { duration: 600, dampingRatio: 0.55 }));
  }, [p, reduce]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, p.get() * 2), transform: [{ scale: 0.8 + 0.2 * p.get() }] }));
  return (
    <View style={{ width: 88, height: 88, borderRadius: radius.pill, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={style}>
        <Icon name="fire" size={48} color={c.accent} />
      </Animated.View>
    </View>
  );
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
    <BackHeader title={t('Rachas')} right={<IconButton icon="help-circle-outline" label={t('Cómo funcionan las rachas')} onPress={() => setRules(true)} />} />
  );
  if (!streak)
    return (
      <Screen header={header}>
        {failed ? <LoadError text={t('No pudimos calcular tu racha.')} onRetry={invalidate} /> : <Loading height={280} />}
      </Screen>
    );
  const { monthly } = streak;
  const target = home?.savings.monthTargetCents ?? 0;
  const saved = home?.savings.setAsideThisMonthCents ?? 0;

  return (
    <Screen header={header} edges={['top', 'bottom']}>
      <Card style={{ alignItems: 'center' }}>
        <Flame />
        <AppText variant="display">{daysText(streak.current)}</AppText>
        <View style={{ alignItems: 'center' }}>
          <Pill tone="neutral" icon="trophy-outline" text={t('Mejor racha: {n}', { n: streak.best })} />
        </View>
        {streak.todayConfirmed ? (
          <View style={{ alignItems: 'center' }}>
            <Pill tone="good" icon="check-circle-outline" text={t('Hoy sin gastos')} />
          </View>
        ) : streak.canConfirmToday ? (
          <Button label={t('Hoy no gasté')} icon="check-circle-outline" onPress={() => void confirmNoSpend()} style={{ alignSelf: 'stretch' }} />
        ) : (
          <AppText variant="caption" muted style={{ textAlign: 'center' }}>
            {t('Hoy se suma al terminar el día, si no pasas tu límite.')}
          </AppText>
        )}
      </Card>

      <Card>
        <MonthPicker month={month} current={current} onChange={setMonth} />
        <StreakCalendar month={month} today={streak.today} days={month === current ? streak.thisMonth : past?.month === month ? past.days : []} />
        <View style={{ height: 1, backgroundColor: c.border }} />
        <StreakLegend />
      </Card>

      <Card>
        <Row gap={space.md}>
          <IconTile icon="calendar-month-outline" round />
          <View style={{ flex: 1 }}>
            <AppText variant="heading">{t('Racha mensual')}</AppText>
            <AppText variant="caption" muted>
              {monthly.lastMonth && monthly.lastOutcome
                ? t(MONTH_TEXT[monthly.lastOutcome], { month: monthLabel(monthly.lastMonth) })
                : t('Suma cuando cierras un mes con tu meta.')}
            </AppText>
          </View>
          <Pill tone="accent" icon="fire" text={plural(monthly.current, t('mes'), t('meses'))} />
        </Row>
        {target > 0 && (
          <View style={{ gap: space.sm }}>
            <AppText variant="caption" muted money>
              {t('Este mes: {saved} de {target}', { saved: formatMoney(saved), target: formatMoney(target) })}
            </AppText>
            <ProgressBar ratio={saved / target} />
          </View>
        )}
      </Card>

      <Card>
        <Row gap={space.md}>
          <View style={{ flex: 1 }}>
            <AppText variant="heading">{t('Protectores')}</AppText>
            <AppText variant="caption" muted>
              {t('Salvan tu racha un día')}
            </AppText>
          </View>
          <Row gap={space.xs}>
            {Array.from({ length: PROTECTORS_PER_MONTH }, (_, i) => (
              <IconTile key={i} icon={i < streak.protectorsLeft ? 'shield' : 'shield-outline'} tone={i < streak.protectorsLeft ? 'primary' : 'neutral'} size={36} round />
            ))}
          </Row>
          <AppText variant="heading">{t('{n} de {total}', { n: streak.protectorsLeft, total: PROTECTORS_PER_MONTH })}</AppText>
        </Row>
      </Card>

      <Sheet visible={rules} onClose={() => setRules(false)} title={t('Cómo funcionan las rachas')}>
        <StreakRules />
      </Sheet>
    </Screen>
  );
};
