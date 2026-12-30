import { type ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, motion, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText } from './primitives';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const HEAD = { width: 6, over: 3 };

/**
 * El aro del día: marcas alrededor de una cifra. Las encendidas son lo que queda; la marca ámbar, hasta dónde llega.
 * Es un dibujo: el texto del centro dice lo mismo. Al montarse se llena y después sigue al dato.
 * Con `half`, medio aro: va de izquierda a derecha y el texto se apoya abajo.
 */
export const DayRing = ({
  size,
  ratio,
  ticks = 60,
  tick = 14,
  thickness = 0.34,
  color,
  track,
  head = true,
  half = false,
  delay = 0,
  children,
}: {
  size: number;
  ratio: number;
  ticks?: number;
  /** Largo de cada marca. */
  tick?: number;
  /** Parte de cada espacio que ocupa la marca. */
  thickness?: number;
  color?: string;
  track?: string;
  head?: boolean;
  half?: boolean;
  delay?: number;
  children?: ReactNode;
}) => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const value = Math.min(1, Math.max(0, ratio));
  const p = useSharedValue(reduce ? value : 0);
  useEffect(() => {
    p.set(reduce ? value : withDelay(delay, withTiming(value, { duration: motion.ring, easing: easeOut })));
  }, [p, value, reduce, delay]);

  const r = (size - tick) / 2 - HEAD.over;
  const length = 2 * Math.PI * r;
  const sweep = half ? 180 : 360;
  // El medio aro tiene una marca en cada punta: un espacio menos que marcas.
  const spaces = half ? ticks - 1 : ticks;
  const step = (length * sweep) / 360 / spaces;
  const on = step * thickness;
  const lit = useAnimatedProps(() => {
    const n = Math.round(p.get() * ticks);
    // Una lista con las marcas encendidas y, al final, un hueco que cubre el resto de la vuelta.
    const dash: number[] = [];
    for (let i = 1; i < n; i++) dash.push(on, step - on);
    dash.push(n > 0 ? on : 0, length);
    return { strokeDasharray: dash, opacity: n > 0 ? 1 : 0 };
  });
  const showHead = head && value > 0 && value < 1;
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${(half ? -90 : 0) + p.get() * sweep}deg` }] }));
  const circle = { cx: size / 2, cy: size / 2, r, strokeWidth: tick, fill: 'none' } as const;
  // La primera marca queda centrada arriba; en el medio aro, a la izquierda.
  const turn = `rotate(${(half ? -180 : -90) - (sweep / spaces) * (thickness / 2)} ${size / 2} ${size / 2})`;
  const rest = half ? [...Array.from({ length: ticks - 1 }, () => [on, step - on]).flat(), on, length] : [on, step - on];
  const whole = [s.whole, { width: size, height: size }];
  return (
    <View style={[s.box, { width: size, height: half ? size / 2 + tick / 2 : size }, half && s.half]}>
      <Svg width={size} height={size} style={whole}>
        <Circle {...circle} stroke={track ?? c.track} strokeDasharray={rest} transform={turn} />
        <AnimatedCircle {...circle} stroke={color ?? c.primary} animatedProps={lit} transform={turn} />
      </Svg>
      {showHead && (
        <Animated.View pointerEvents="none" style={[whole, s.head, spin]}>
          <View style={{ width: HEAD.width, height: tick + 2 * HEAD.over, borderRadius: HEAD.width / 2, backgroundColor: c.accent }} />
        </Animated.View>
      )}
      {children}
    </View>
  );
};

const s = StyleSheet.create({
  box: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', gap: space.xs },
  half: { justifyContent: 'flex-end', gap: 0 },
  whole: { position: 'absolute', left: 0, top: 0 },
  head: { alignItems: 'center' },
});

/** Tamaño de letra con el que `text` cabe en `width`: Poppins en negrita ocupa unos 0.66 em por cifra. */
export const fitFigure = (whole: string, decimals: string, size: number, width: number): number => {
  const ems = 0.4 * 1.25 + 0.1 + [...whole].reduce((sum, ch) => sum + (/\d/.test(ch) ? 0.63 : 0.3), 0) + (decimals ? 0.5 * (0.3 + decimals.length * 0.66) : 0);
  return Math.min(size, Math.floor(width / ems));
};

/** La cifra que manda en la pantalla: soles grandes, símbolo y céntimos pequeños. Una sola por pantalla. */
export const BigAmount = ({
  text,
  size = 60,
  width = 320,
  color,
  live,
}: {
  /** Con el formato de siempre: "S/ 1,234.50" o "S/ 12". */
  text: string;
  size?: number;
  /** Ancho disponible: un monto largo se achica para caber en una línea. */
  width?: number;
  color?: string;
  /** Se anuncia al cambiar. */
  live?: boolean;
}) => {
  const c = useTheme();
  const [sign, amount] = text.split('S/ ');
  const [whole, decimals = ''] = amount.split('.');
  const main = fitFigure(sign + whole, decimals, size, width);
  const fg = color ?? c.text;
  // Las partes chicas llevan el alto de línea de la grande: en Android el de un trozo vale para toda la línea y recortaría las cifras.
  const lineHeight = Math.round(main * 1.2);
  const part = (scale: number) => ({ fontSize: Math.round(main * scale), lineHeight, letterSpacing: 0 });
  return (
    <AppText
      variant="display"
      money
      color={fg}
      numberOfLines={1}
      maxFontSizeMultiplier={1}
      accessibilityLabel={text}
      accessibilityLiveRegion={live ? 'polite' : undefined}
      style={{ fontSize: main, lineHeight, letterSpacing: -main * 0.035, textAlign: 'center' }}
    >
      <AppText variant="display" color={fg} style={part(0.4)}>{`${sign}S/ `}</AppText>
      {whole}
      {text.includes('.') && <AppText variant="display" money color={fg} style={part(0.5)}>{`.${decimals}`}</AppText>}
    </AppText>
  );
};

/** Cifra que abre una pantalla: qué es, cuánto y una línea que la explica. */
export const Figure = ({ label, text, detail, color }: { label: string; text: string; detail?: string; color?: string }) => (
  <View style={{ alignItems: 'center', gap: space.xs, paddingVertical: space.sm }}>
    <AppText muted>{label}</AppText>
    <BigAmount text={text} size={40} color={color} />
    {detail && (
      <AppText variant="note" muted money style={{ textAlign: 'center' }}>
        {detail}
      </AppText>
    )}
  </View>
);
