import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { msg, t } from '@/app/shared/i18n';
import { easeOut, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Icon, type IconName } from './primitives';

export type PasswordCheck = { label: string; ok: boolean };

const LEVELS: { label: string; icon: IconName }[] = [
  { label: msg('Débil'), icon: 'alert-circle-outline' },
  { label: msg('Media'), icon: 'alert-outline' },
  { label: msg('Fuerte'), icon: 'check-circle-outline' },
];

/**
 * Barra de 3 niveles + reglas como chips que se marcan solas. Las reglas llegan de fuera
 * (las define el dominio de quien la usa). Nivel = reglas cumplidas: color + icono + texto.
 */
export const PasswordStrength = ({ checks, empty }: { checks: readonly PasswordCheck[]; empty: boolean }) => {
  const c = useTheme();
  const met = checks.filter((k) => k.ok).length;
  const level = Math.max(0, Math.min(LEVELS.length, met) - 1);
  const tone = [c.bad, c.warn, c.good][level];
  return (
    <View style={s.root}>
      <View style={s.barRow}>
        <View style={s.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {LEVELS.map((l, i) => (
            <Segment key={l.label} on={!empty && i <= level} color={tone} track={c.surfaceAlt} />
          ))}
        </View>
        {!empty && (
          <View style={s.level} accessibilityLiveRegion="polite" accessibilityLabel={t('Seguridad: {level}', { level: t(LEVELS[level].label) })}>
            <Icon name={LEVELS[level].icon} size={16} color={tone} />
            <AppText variant="caption" color={tone}>
              {t(LEVELS[level].label)}
            </AppText>
          </View>
        )}
      </View>
      <View style={s.chips}>
        {checks.map((k) => (
          <View
            key={k.label}
            accessibilityLabel={`${k.label}: ${k.ok ? t('cumplido') : t('pendiente')}`}
            style={[s.chip, { backgroundColor: k.ok ? c.goodSoft : c.surfaceAlt }]}
          >
            <Icon name={k.ok ? 'check-circle' : 'circle-outline'} size={16} color={k.ok ? c.onGoodSoft : c.textMuted} />
            <AppText variant="caption" color={k.ok ? c.onGoodSoft : c.text}>
              {k.label}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
};

/** Cada tramo se llena con scaleX desde la izquierda: sin animar ancho. */
const Segment = ({ on, color, track }: { on: boolean; color: string; track: string }) => {
  const fill = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    fill.set(withTiming(on ? 1 : 0, { duration: motion.fast, easing: easeOut }));
  }, [on, fill]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.get() }] }));
  return (
    <View style={[s.segment, { backgroundColor: track }]}>
      <Animated.View style={[StyleSheet.absoluteFill, s.fillOrigin, { backgroundColor: color }, style]} />
    </View>
  );
};

const s = StyleSheet.create({
  root: { gap: space.sm },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  bar: { flex: 1, flexDirection: 'row', gap: space.xs },
  segment: { flex: 1, height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fillOrigin: { transformOrigin: 'left center' },
  level: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minWidth: 64 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
  },
});
