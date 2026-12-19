import { type ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { easeOut, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText } from './primitives';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Anillo de avance con algo al centro. */
export const ProgressRing = ({
  ratio,
  size = 56,
  stroke = 6,
  color,
  children,
}: {
  ratio: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
}) => {
  const c = useTheme();
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const value = Math.min(1, Math.max(0, ratio));
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(value, { duration: motion.fill, easing: easeOut }));
  }, [p, value]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - p.get()) }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.surfaceAlt} strokeWidth={stroke} fill="none" />
        {value > 0 && (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color ?? c.primary}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={length}
            animatedProps={props}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </Svg>
      {children}
    </View>
  );
};

const Segment = ({
  sweep,
  from,
  share,
  color,
  size,
  stroke,
  gap,
}: {
  sweep: SharedValue<number>;
  from: number;
  share: number;
  color: string;
  size: number;
  stroke: number;
  gap: number;
}) => {
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const props = useAnimatedProps(() => ({
    strokeDasharray: [Math.max(0.01, share * length * sweep.get() - gap), length],
    strokeDashoffset: -from * length * sweep.get(),
  }));
  return (
    <AnimatedCircle
      cx={size / 2}
      cy={size / 2}
      r={r}
      stroke={color}
      strokeWidth={stroke}
      fill="none"
      animatedProps={props}
      transform={`rotate(-90 ${size / 2} ${size / 2})`}
    />
  );
};

/** Dona por partes. Las cifras van en la leyenda: aquí el dibujo es decorativo. */
export const Donut = ({
  parts,
  size = 120,
  stroke = 18,
  children,
}: {
  parts: { color: string; value: number }[];
  size?: number;
  stroke?: number;
  children?: ReactNode;
}) => {
  const total = parts.reduce((sum, x) => sum + x.value, 0) || 1;
  const sweep = useSharedValue(0);
  useEffect(() => {
    sweep.set(withTiming(1, { duration: motion.fill, easing: easeOut }));
  }, [sweep]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        {parts.map((x, i) => (
          <Segment
            key={i}
            sweep={sweep}
            from={parts.slice(0, i).reduce((sum, p) => sum + p.value, 0) / total}
            share={x.value / total}
            color={x.color}
            size={size}
            stroke={stroke}
            gap={parts.length > 1 ? 2 : 0}
          />
        ))}
      </Svg>
      {children}
    </View>
  );
};

export interface BarPair {
  label: string;
  current: number;
  previous: number;
  /** Lectura completa del día para lector de pantalla. */
  description: string;
}

const CHART_HEIGHT = 96;

const Bar = ({ ratio, color, delay }: { ratio: number; color: string; delay: number }) => {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withDelay(delay, withTiming(1, { duration: motion.fill, easing: easeOut })));
  }, [p, delay]);
  const height = ratio > 0 ? Math.max(4, ratio * CHART_HEIGHT) : 0;
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - p.get()) * height }] }));
  return (
    <View style={s.slot}>
      <Animated.View style={[s.bar, { height, backgroundColor: color }, style]} />
    </View>
  );
};

/** Barras por día: esta semana junto a la anterior. Crecen desde abajo una sola vez. */
export const BarChart = ({ data }: { data: BarPair[] }) => {
  const c = useTheme();
  const max = Math.max(1, ...data.flatMap((d) => [d.current, d.previous]));
  return (
    <View style={s.chart}>
      {data.map((d, i) => (
        <View key={i} accessible accessibilityLabel={d.description} style={s.day}>
          <View style={[s.pair, { borderBottomColor: c.border }]}>
            <Bar ratio={d.current / max} color={c.primary} delay={i * 30} />
            <Bar ratio={d.previous / max} color={c.borderStrong} delay={i * 30 + 30} />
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
    flexDirection: 'row',
    alignSelf: 'stretch',
    justifyContent: 'center',
    gap: 3,
    height: CHART_HEIGHT,
    alignItems: 'flex-end',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  slot: { width: 10, height: CHART_HEIGHT, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: 10, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  dot: { width: 8, height: 8, borderRadius: radius.pill },
});
