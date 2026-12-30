import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Icon } from '@/app/shared/presentation/components/primitives';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, medal, radius, streakIntro, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Cuadro del dibujo: el disco arriba y la cinta debajo. */
const BOX = { w: 120, h: 150, cy: 56, r: 50 };
const TAILS = ['M36 88 24 144 43 134 55 148 64 92Z', 'M84 88 96 144 77 134 65 148 56 92Z'];
const SPARKS = 10;
const { medalAt, flipMs, shineMs } = streakIntro;

const buzz = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);

const Ribbon = ({ colors }: { colors: readonly [string, string] }) => (
  <Svg width="100%" height="100%" viewBox={`0 0 ${BOX.w} ${BOX.h}`} style={StyleSheet.absoluteFill}>
    {TAILS.map((d, i) => (
      <Path key={d} d={d} fill={colors[i]} />
    ))}
  </Svg>
);

const Disc = ({ id, size, face, edge, ring }: { id: string; size: number; face: readonly [string, string]; edge: string; ring: string }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
    <Defs>
      <LinearGradient id={id} x1="0.2" y1="0" x2="0.8" y2="1">
        <Stop offset="0" stopColor={face[0]} />
        <Stop offset="1" stopColor={face[1]} />
      </LinearGradient>
    </Defs>
    <Circle cx={50} cy={50} r={48} fill={`url(#${id})`} stroke={edge} strokeWidth={3} />
    <Circle cx={50} cy={50} r={39} fill="none" stroke={ring} strokeWidth={1.5} strokeDasharray={[1.5, 4]} strokeLinecap="round" />
  </Svg>
);

const Spark = ({ index, reach, burst }: { index: number; reach: number; burst: SharedValue<number> }) => {
  const angle = (index / SPARKS) * 2 * Math.PI + 0.3;
  const far = reach * (index % 2 ? 1.34 : 1.18);
  const style = useAnimatedStyle(() => {
    const p = burst.get();
    const d = reach * 0.8 + (far - reach * 0.8) * p;
    return { opacity: p === 0 ? 0 : 1 - p * p, transform: [{ translateX: Math.cos(angle) * d }, { translateY: Math.sin(angle) * d }] };
  });
  return <Animated.View style={[s.spark, index % 2 ? s.small : null, style]} />;
};

/**
 * La medalla del mes. Cerrada, gris y con candado; al cumplir la meta gira, queda dorada, un brillo la cruza y el
 * teléfono vibra. `celebrate`: false si ya se vio abrirse; entonces sale dorada, sin volver a pasar por el candado.
 * Es un dibujo: el texto que la acompaña dice lo mismo.
 */
export const Medal = ({ width, open, celebrate }: { width: number; open: boolean; celebrate: boolean }) => {
  const c = useTheme();
  const still = useReduceMotion() || !celebrate;
  const turn = useSharedValue(open && still ? 1 : 0);
  const shine = useSharedValue(0);
  const burst = useSharedValue(0);
  useEffect(() => {
    turn.set(!open || still ? Number(open) : withDelay(medalAt, withTiming(1, { duration: flipMs, easing: Easing.inOut(Easing.cubic) }, (done) => done && scheduleOnRN(buzz))));
    shine.set(0);
    burst.set(0);
    if (!open || still) return;
    shine.set(withDelay(medalAt + flipMs, withTiming(1, { duration: shineMs, easing: Easing.inOut(Easing.quad) })));
    burst.set(withDelay(medalAt + flipMs * 0.6, withTiming(1, { duration: shineMs, easing: easeOut })));
  }, [open, still, turn, shine, burst]);

  const k = width / BOX.w;
  const size = BOX.r * 2 * k;
  // Media vuelta: a la mitad el disco está de canto, y ahí cambia la cara.
  const flip = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.02, Math.abs(Math.cos(turn.get() * Math.PI))) }] }));
  const shut = useAnimatedStyle(() => ({ opacity: turn.get() < 0.5 ? 1 : 0 }));
  const gold = useAnimatedStyle(() => ({ opacity: turn.get() < 0.5 ? 0 : 1 }));
  const color = useAnimatedStyle(() => ({ opacity: turn.get() }));
  const sweep = useAnimatedStyle(() => ({ opacity: shine.get() === 0 || shine.get() === 1 ? 0 : 0.55, transform: [{ translateX: (shine.get() * 2.4 - 1.2) * size }, { rotate: '20deg' }] }));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height: BOX.h * k }}>
      <Ribbon colors={[c.surfaceAlt, c.track]} />
      <Animated.View style={[StyleSheet.absoluteFill, color]}>
        <Ribbon colors={medal.ribbon} />
      </Animated.View>
      <View style={[s.center, { left: (width - size) / 2, top: BOX.cy * k - size / 2, width: size, height: size }]}>
        {open && !still && Array.from({ length: SPARKS }, (_, i) => <Spark key={i} index={i} reach={size / 2} burst={burst} />)}
        <Animated.View style={[StyleSheet.absoluteFill, flip]}>
          <Animated.View style={[StyleSheet.absoluteFill, s.center, shut]}>
            <Disc id="shut" size={size} face={[c.surfaceAlt, c.track]} edge={c.borderStrong} ring={c.borderStrong} />
            <Icon name="lock" size={size * 0.4} color={c.textMuted} />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, s.center, s.face, gold]}>
            <Disc id="gold" size={size} face={medal.gold} edge={medal.edge} ring={medal.edge} />
            <Icon name="star" size={size * 0.56} color={medal.star} />
            <Animated.View style={[s.shine, { width: size * 0.28, height: size * 1.4 }, sweep]} />
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  face: { borderRadius: radius.pill, overflow: 'hidden' },
  shine: { position: 'absolute', backgroundColor: medal.star },
  spark: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: medal.gold[1] },
  small: { width: 4, height: 4, borderRadius: 2 },
});
