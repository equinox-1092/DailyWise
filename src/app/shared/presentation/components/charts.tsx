import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { easeOut, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText } from './primitives';

export interface BarPair {
  label: string;
  current: number;
  /** Sin esto, una sola barra. */
  previous?: number;
  /** Lectura completa del día para lector de pantalla. */
  description: string;
}

const Bar = ({ ratio, color, delay, max }: { ratio: number; color: string; delay: number; max: number }) => {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withDelay(delay, withTiming(1, { duration: motion.fill, easing: easeOut })));
  }, [p, delay]);
  const height = ratio > 0 ? Math.max(4, ratio * max) : 0;
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - p.get()) * height }] }));
  return (
    <View style={[s.slot, { height: max }]}>
      <Animated.View style={[s.bar, { height, backgroundColor: color }, style]} />
    </View>
  );
};

/** Dos barras por fecha, lo actual y su comparación. Crecen desde abajo una sola vez. `before`: la comparación va primero. */
export const BarChart = ({ data, height = 120, before }: { data: BarPair[]; height?: number; before?: boolean }) => {
  const c = useTheme();
  const max = Math.max(1, ...data.flatMap((d) => [d.current, d.previous ?? 0]));
  return (
    <View style={s.chart}>
      {data.map((d, i) => (
        <View key={i} accessible accessibilityLabel={d.description} style={s.day}>
          <View style={[s.pair, { height, flexDirection: before ? 'row-reverse' : 'row', borderBottomColor: c.border }]}>
            <Bar ratio={d.current / max} color={c.primary} delay={i * 30} max={height} />
            {d.previous !== undefined && <Bar ratio={d.previous / max} color={c.track} delay={i * 30 + 30} max={height} />}
          </View>
          <AppText variant="caption" muted>
            {d.label}
          </AppText>
        </View>
      ))}
    </View>
  );
};

/** Punto de color con su nombre, para leyendas. */
export const LegendDot = ({ color, label }: { color: string; label: string }) => (
  <View style={s.legend}>
    <View style={[s.dot, { backgroundColor: color }]} />
    <AppText variant="caption" muted>
      {label}
    </AppText>
  </View>
);

const s = StyleSheet.create({
  chart: { flexDirection: 'row' },
  day: { alignItems: 'center', gap: space.xs, flex: 1 },
  pair: {
    alignSelf: 'stretch',
    justifyContent: 'center',
    gap: space.xs,
    alignItems: 'flex-end',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  slot: { width: 12, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: 12, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, flexShrink: 1 },
  dot: { width: 12, height: 12, borderRadius: radius.sm / 2 },
});
