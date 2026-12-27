import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { t } from '@/app/shared/i18n';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { FLAME } from '@/app/shared/presentation/theme/brand-shape';
import { brand, easeOut, entry, useTheme } from '@/app/shared/presentation/theme/tokens';
import { pop, seg } from './brand-motion';

/*
 * La D del logo hecha con bordes de vistas y no con SVG: al ampliarla sigue nítida, y su hueco es un hueco de
 * verdad. Medidas de `brand-shape`, en unidades del dibujo; `U` las pasa a dp.
 */
const D = { width: 308, height: 315, band: 56, left: 38, right: 157 } as const;
const U = entry.markHeight / D.height;
/** Radio del hueco de la D: ampliado hasta cubrir la pantalla, la D ya quedó fuera. */
const WINDOW = (D.height / 2 - D.band) * U;
/** El corte del verde pasa por la mitad del trazo de la D, que tapa la unión. */
const CUT = D.band / 2;

/** Forma de la D con `inset` hacia dentro y un borde de `border` dp hacia fuera. */
const shape = (inset: number, border = 0) => ({
  width: (D.width - 2 * inset) * U + 2 * border,
  height: (D.height - 2 * inset) * U + 2 * border,
  borderTopLeftRadius: (D.left - inset) * U + border,
  borderBottomLeftRadius: (D.left - inset) * U + border,
  borderTopRightRadius: (D.right - inset) * U + border,
  borderBottomRightRadius: (D.right - inset) * U + border,
});

/**
 * Bienvenida al ingresar o crear la cuenta: el logo se arma sobre el verde de la marca y se entra a la app por el
 * hueco de la D. Solo presentación: la pantalla siguiente se monta debajo. Tocar la salta. `onDone`: terminó de abrirse.
 */
export const EntradaAnimada = ({ onDone }: { onDone: () => void }) => {
  const c = useTheme();
  const reduceMotion = useReduceMotion();
  const { width, height } = useWindowDimensions();
  /** Radio que cubre la pantalla desde el centro, con margen para las barras del sistema. */
  const reach = Math.ceil(Math.hypot(width, height) * 0.6);
  const now = useSharedValue<number>(reduceMotion ? entry.hold : 0);
  const open = useSharedValue(0);
  const fade = useSharedValue(1);
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!reduceMotion) now.set(withTiming(entry.hold, { duration: entry.hold, easing: Easing.linear }));
    const timer = setTimeout(() => setLeaving(true), entry.hold);
    return () => clearTimeout(timer);
    // Solo al montar: la secuencia se reproduce una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!leaving) return;
    now.set(entry.hold);
    // Con "reducir movimiento" no hay acercamiento: un fundido, que no desplaza nada.
    if (reduceMotion) fade.set(withTiming(0, { duration: entry.exitMs, easing: easeOut, reduceMotion: ReduceMotion.Never }));
    else open.set(withTiming(1, { duration: entry.exitMs, easing: Easing.in(Easing.quad) }));
    const timer = setTimeout(() => done.current(), entry.exitMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);

  const rootStyle = useAnimatedStyle(() => ({ opacity: fade.get() * seg(now.get(), 0, entry.coverMs) }));
  // Exponencial: así el acercamiento se siente parejo.
  const zoom = useAnimatedStyle(() => ({ transform: [{ scale: (reach / WINDOW) ** open.get() }] }));
  // El hueco se destapa al empezar a acercarse.
  const plug = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - open.get() * 5) }));
  const letter = useAnimatedStyle(() => ({
    // Se desvanece solo al final, cuando el trazo ya sale por los bordes.
    opacity: seg(now.get(), entry.markAt, entry.markAt + 200) * Math.min(1, 4 - open.get() * 4),
    transform: [{ scale: 0.7 + 0.3 * pop(now.get(), entry.markAt, entry.markAt + entry.markMs) }],
  }));
  const flame = useAnimatedStyle(() => {
    const k = pop(now.get(), entry.flameAt, entry.flameAt + entry.flameMs);
    return { opacity: seg(now.get(), entry.flameAt, entry.flameAt + 150) * Math.max(0, 1 - open.get() * 5), transform: [{ translateY: 14 * (1 - k) }, { scale: 0.4 + 0.6 * k }] };
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, rootStyle]} accessibilityViewIsModal>
      <StatusBar style="light" />
      <Pressable
        style={s.fill}
        onPress={() => setLeaving(true)}
        accessibilityRole="button"
        accessibilityLabel={t('Entrando')}
        accessibilityHint={t('Toca para saltar la introducción.')}
      >
        <View style={[StyleSheet.absoluteFill, s.center]} pointerEvents="none">
          <Animated.View style={[s.center, zoom]}>
            <View style={[s.piece, shape(CUT, reach), { borderWidth: reach, borderColor: c.scene }]} />
            <Animated.View style={[s.piece, shape(CUT - 4), { backgroundColor: c.scene }, plug]} />
            <Animated.View style={[s.piece, shape(0), { borderWidth: D.band * U, borderColor: c.onScene }, letter]} />
            <Animated.View style={[s.piece, flame]}>
              <Svg width={320 * U} height={320 * U} viewBox="96 96 320 320">
                <Path d={FLAME} fill={brand.flame} />
              </Svg>
            </Animated.View>
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  );
};

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  piece: { position: 'absolute' },
});
