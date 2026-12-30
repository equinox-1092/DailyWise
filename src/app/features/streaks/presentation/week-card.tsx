import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Keyframe, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import type { StreakWeek } from '@/app/features/streaks/domain/streak-week';
import type { LocalDate } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { StreakClip } from '@/app/shared/presentation/components/celebration';
import { AppText, Card, Icon, Row } from '@/app/shared/presentation/components/primitives';
import { weekInitials } from '@/app/shared/presentation/format/format';
import { useReduceMotion, useTextScale } from '@/app/shared/presentation/prefs';
import { easeOut, motion, radius, space, streakIntro, type, useTheme } from '@/app/shared/presentation/theme/tokens';
import { kindOf } from './streak-calendar';

/** Sube desde el número anterior, como un contador. */
const Counter = ({ value }: { value: number }) => {
  const reduce = useReduceMotion();
  const scale = useTextScale();
  const still = reduce || value === 0;
  const p = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    p.set(still ? 1 : withDelay(streakIntro.countAt, withTiming(1, { duration: motion.fill, easing: easeOut })));
  }, [p, still, value]);
  const next = useAnimatedStyle(() => ({ transform: [{ translateY: `${(1 - p.get()) * 100}%` }] }));
  const before = useAnimatedStyle(() => ({ transform: [{ translateY: `${-p.get() * 100}%` }] }));
  const size = { fontSize: 56 * scale, lineHeight: 64 * scale, fontFamily: type.display.fontFamily, letterSpacing: -2 };
  return (
    <View style={s.counter}>
      <Animated.View style={next}>
        <AppText variant="display" money maxFontSizeMultiplier={1.2} style={size}>
          {value}
        </AppText>
      </Animated.View>
      {!still && (
        <Animated.View style={[s.before, before]}>
          <AppText variant="display" money maxFontSizeMultiplier={1.2} style={size}>
            {value - 1}
          </AppText>
        </Animated.View>
      )}
    </View>
  );
};

const WeekDay = ({ initial, index, date, result, today, confirmed }: { initial: string; index: number; confirmed: boolean; today: LocalDate } & StreakWeek['days'][number]) => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const isToday = date === today;
  // Hoy lleva el mismo verde que en el calendario.
  const look = !isToday && result && {
    bien: { icon: 'check-bold', bg: c.accent, fg: c.onAccent },
    salvo: { icon: 'shield', bg: c.accentSoft, fg: c.onAccentSoft },
    paso: { icon: 'close-thick', bg: c.badSoft, fg: c.onBadSoft },
    nada: { icon: 'minus', bg: c.surfaceAlt, fg: c.textMuted },
  }[kindOf(result)];
  const pop = new Keyframe({ 0: { opacity: 0, transform: [{ scale: 0.6 }] }, 100: { opacity: 1, transform: [{ scale: 1 }], easing: easeOut } });
  return (
    <View style={s.day}>
      <AppText variant="caption" color={isToday ? c.text : c.textMuted} maxFontSizeMultiplier={1.2}>
        {initial}
      </AppText>
      <View style={[s.dot, { backgroundColor: isToday ? 'transparent' : c.surfaceAlt }, isToday && { borderWidth: 2, borderColor: c.primary }]}>
        {isToday && confirmed && <Icon name="check-bold" size={12} color={c.primary} />}
        {look && (
          <Animated.View entering={reduce ? undefined : pop.duration(motion.base).delay(streakIntro.daysAt + streakIntro.dayStep * index)} style={[StyleSheet.absoluteFill, s.mark, { backgroundColor: look.bg }]}>
            <Icon name={look.icon} size={14} color={look.fg} />
          </Animated.View>
        )}
      </View>
    </View>
  );
};

/** La racha: la llama, los días seguidos y cómo va la semana. */
export const WeekCard = ({ current, best, week, today, confirmed }: { current: number; best: number; week: StreakWeek; today: LocalDate; confirmed: boolean }) => {
  const c = useTheme();
  const toBest = best - current + 1;
  const record = current > 1 && current === best;
  const count = { n: week.done, total: 7 };
  return (
    <Card>
      <Row gap={space.md}>
        <View style={s.flame}>
          <StreakClip height={136} still={current === 0} />
        </View>
        <View style={{ flex: 1 }}>
          <View accessible accessibilityRole="header" accessibilityLabel={`${current} ${current === 1 ? t('día seguido') : t('días seguidos')}${record ? `, ${t('récord')}` : ''}`}>
            <Counter value={current} />
            <View style={s.caption}>
              <AppText variant="heading">{current === 1 ? t('día seguido') : t('días seguidos')}</AppText>
              {record && (
                <View style={[s.record, { backgroundColor: c.accentSoft }]}>
                  <AppText variant="caption" color={c.onAccentSoft}>
                    {t('récord')}
                  </AppText>
                </View>
              )}
            </View>
          </View>
          {/* El lector oye el resumen de abajo; el detalle de cada día está en el calendario. */}
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.week}>
            {week.days.map((d, i) => (
              <WeekDay key={d.date} initial={weekInitials()[i]} index={i} today={today} confirmed={confirmed} {...d} />
            ))}
          </View>
          <AppText variant="note" muted money>
            {week.done === 7 ? t('Semana completa, {n} de {total}', count) : week.past ? t('La semana pasada, {n} de {total}', count) : t('Esta semana, {n} de {total}', count)}
          </AppText>
          {!record && (
            <AppText variant="note" muted>
              {best === 0 ? t('Hoy se suma al terminar el día, si no pasas tu límite') : toBest > 1 ? t('Te faltan {n} para superar tu mejor racha', { n: toBest }) : t('Es tu mejor racha')}
            </AppText>
          )}
        </View>
      </Row>
    </Card>
  );
};

const s = StyleSheet.create({
  // La hoja de la llama deja aire arriba para cuando crece.
  flame: { marginTop: -space.xl, marginLeft: -space.sm },
  counter: { alignSelf: 'flex-start', overflow: 'hidden' },
  before: { position: 'absolute', left: 0, top: 0 },
  caption: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm },
  record: { paddingHorizontal: space.sm, borderRadius: radius.pill },
  week: { flexDirection: 'row', maxWidth: 280, marginTop: space.md, marginBottom: space.sm },
  day: { flex: 1, alignItems: 'center', gap: space.xs },
  dot: { width: '84%', maxWidth: 26, aspectRatio: 1, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  mark: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
