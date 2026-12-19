import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { t } from '@/app/shared/i18n';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { brand, easeOut, intro, motion, space, type, useTheme } from '@/app/shared/presentation/theme/tokens';
import { FLAME_ORIGIN, MarkFlame, MarkStack, MarkTile } from './brand-mark';

/**
 * Introducción de marca, solo de presentación: no sabe qué se carga ni adónde se va.
 * - `ready`: la carga (base de datos y sesión) terminó. Se espera sin bucles: el logo queda quieto.
 * - `onShown`: el primer cuadro ya está en pantalla; momento de ocultar el splash nativo.
 * - `onDone`: el fundido de salida terminó; la pantalla de debajo ya es la siguiente.
 * Todo se anima con opacity y transform en el hilo de UI. Tocar la salta.
 */
export const IntroAnimada = ({ ready, onShown, onDone }: { ready: boolean; onShown: () => void; onDone: () => void }) => {
  const c = useTheme();
  const reduceMotion = useReduceMotion();
  const mark = useSharedValue<number>(intro.startScale); // igual que el splash nativo: sin salto
  const flame = useSharedValue(1);
  const glow = useSharedValue(0);
  const daily = useSharedValue(0);
  const wise = useSharedValue(0);
  const fade = useSharedValue(1);
  const [played, setPlayed] = useState(false);
  const leaving = useRef(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  const settle = () => {
    // Asignar un valor fijo cancela la animación en curso: queda el logo final, quieto.
    mark.set(1);
    flame.set(1);
    glow.set(0);
    daily.set(1);
    wise.set(1);
  };

  useEffect(() => {
    if (reduceMotion) {
      settle();
      const t = setTimeout(() => setPlayed(true), intro.reducedHold);
      return () => clearTimeout(t);
    }
    const half = { duration: intro.flameMs / 2, easing: easeOut };
    const rise = { duration: intro.textMs, easing: easeOut };
    mark.set(withSpring(1, { duration: intro.springMs, dampingRatio: 0.85 }));
    flame.set(withDelay(intro.flameAt, withSequence(withTiming(intro.flamePeak, half), withTiming(1, half))));
    glow.set(withDelay(intro.flameAt, withSequence(withTiming(1, half), withTiming(0, half))));
    daily.set(withDelay(intro.textAt, withTiming(1, rise)));
    wise.set(withDelay(intro.textAt + intro.wiseDelay, withTiming(1, rise)));
    const t = setTimeout(() => setPlayed(true), intro.hold);
    return () => clearTimeout(t);
    // Solo al montar: la secuencia se reproduce una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sale en cuanto la secuencia terminó (o se saltó) y la carga está lista; ni antes ni más tarde.
  useEffect(() => {
    if (!played || !ready || leaving.current) return;
    leaving.current = true;
    // El fundido se conserva con "reducir movimiento": la opacidad no desplaza nada.
    fade.set(withTiming(0, { duration: intro.exitMs, easing: easeOut, reduceMotion: ReduceMotion.Never }));
    // Sin limpieza: si el padre se vuelve a pintar a mitad del fundido, el aviso igual debe llegar.
    setTimeout(() => done.current(), intro.exitMs);
  }, [played, ready, fade]);

  const skip = () => {
    settle();
    setPlayed(true);
  };

  const rootStyle = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const markStyle = useAnimatedStyle(() => ({ transform: [{ scale: mark.get() }] }));
  const flameStyle = useAnimatedStyle(() => ({ transform: [{ scale: flame.get() }] }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.get() }));
  const dailyStyle = useAnimatedStyle(() => ({
    opacity: daily.get(),
    transform: [{ translateY: (1 - daily.get()) * motion.shift }],
  }));
  const wiseStyle = useAnimatedStyle(() => ({
    opacity: wise.get(),
    transform: [{ translateY: (1 - wise.get()) * motion.shift }],
  }));

  const size = intro.markSize;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }, rootStyle]}
      onLayout={onShown}
      accessibilityViewIsModal
    >
      <Pressable
        style={s.fill}
        onPress={skip}
        accessibilityRole="button"
        accessibilityLabel={t('DailyWise. Cargando.')}
        accessibilityHint={t('Toca para saltar la introducción.')}
      >
        {/* Centrado en la pantalla completa, igual que el splash nativo. */}
        <Animated.View style={[{ width: size, height: size }, markStyle]}>
          <MarkTile size={size} />
          <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: FLAME_ORIGIN }, flameStyle]}>
            <MarkFlame size={size} />
            <Animated.View style={[StyleSheet.absoluteFill, glowStyle]}>
              <MarkFlame size={size} glow />
            </Animated.View>
          </Animated.View>
          <View style={StyleSheet.absoluteFill}>
            <MarkStack size={size} />
          </View>
        </Animated.View>

        <View style={[s.wordmark, { marginTop: size / 2 + space.lg }]} importantForAccessibility="no-hide-descendants">
          <Animated.View style={dailyStyle}>
            <Text style={[type.wordmark, { color: c.primary }]}>Daily</Text>
          </Animated.View>
          <Animated.View style={wiseStyle}>
            <Text style={[type.wordmark, { color: brand.flame }]}>Wise</Text>
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  );
};

const s = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  wordmark: { position: 'absolute', top: '50%', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center' },
});
