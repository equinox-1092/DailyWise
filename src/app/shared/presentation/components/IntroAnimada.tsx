import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, ReduceMotion, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { t } from '@/app/shared/i18n';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { brand, easeOut, intro, type, useTheme } from '@/app/shared/presentation/theme/tokens';
import { FRAME, MarkD, MarkFlame } from './brand-mark';
import { bump, Burst, Ignite, pop, seg } from './brand-motion';

/** Logo horizontal centrado: símbolo, espacio y palabra. */
const MARK_X = -(intro.lockupGap + intro.wordWidth) / 2;
const WORD_X = (intro.markSize * intro.lockupScale + intro.lockupGap) / 2;

/** Una letra del nombre. "Daily" se descubre de izquierda a derecha; las de "Wise" entran saltando. */
const Letter = ({ char, at, hop, color, now }: { char: string; at: number; hop: boolean; color: string; now: SharedValue<number> }) => {
  const style = useAnimatedStyle(() => {
    const shown = seg(now.get(), at, at + 200);
    return {
      opacity: shown,
      transform: [{ translateX: hop ? 0 : -6 * (1 - shown) }, { translateY: hop ? -12 * bump(now.get(), at, at + 360) : 0 }],
    };
  });
  return (
    <Animated.View style={style}>
      <Text allowFontScaling={false} style={[type.wordmark, { color }]}>
        {char}
      </Text>
    </Animated.View>
  );
};

const LETTERS = [...'DailyWise'].map((char, i) => ({
  char,
  hop: i >= 5,
  at: i < 5 ? intro.textAt + i * 50 : intro.wiseAt + (i - 5) * 60,
}));

/**
 * Introducción de marca, solo de presentación: no sabe qué se carga ni adónde se va.
 * - `ready`: la carga (base de datos y sesión) terminó. Se espera sin bucles: el logo queda quieto.
 * - `onShown`: el primer cuadro ya está en pantalla; momento de ocultar el splash nativo.
 * - `onDone`: el fundido de salida terminó; la pantalla de debajo ya es la siguiente.
 * La D crece, se enciende la llama, se corre a la izquierda y aparece el nombre. Todo con opacity y
 * transform en el hilo de UI, desde una sola línea de tiempo (`now`, en ms). Tocar la salta.
 */
export const IntroAnimada = ({ ready, onShown, onDone }: { ready: boolean; onShown: () => void; onDone: () => void }) => {
  const c = useTheme();
  const reduceMotion = useReduceMotion();
  const now = useSharedValue<number>(reduceMotion ? intro.total : 0);
  const fade = useSharedValue(1);
  const [played, setPlayed] = useState(false);
  const leaving = useRef(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!reduceMotion) now.set(withTiming(intro.total, { duration: intro.total, easing: Easing.linear }));
    const timer = setTimeout(() => setPlayed(true), reduceMotion ? intro.reducedHold : intro.hold);
    return () => clearTimeout(timer);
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
    // Asignar un valor fijo cancela la animación en curso: queda el logo final, quieto.
    now.set(intro.total);
    setPlayed(true);
  };

  const rootStyle = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const markStyle = useAnimatedStyle(() => {
    const slide = seg(now.get(), intro.slideAt, intro.slideAt + 450);
    // Empieza al tamaño del splash nativo: sin salto.
    const grown = intro.startScale + (1 - intro.startScale) * pop(now.get(), 0, 450);
    return { transform: [{ translateX: MARK_X * slide }, { scale: grown + (intro.lockupScale - grown) * slide }] };
  });
  // La llama del splash se apaga y vuelve a encenderse.
  const splashFlame = useAnimatedStyle(() => {
    const out = seg(now.get(), 120, 320);
    return { opacity: 1 - out, transform: [{ scale: 1 - 0.75 * out }] };
  });
  const glint = useAnimatedStyle(() => {
    const p = bump(now.get(), intro.total - 350, intro.total);
    return { opacity: p, transform: [{ scale: 0.5 + 0.5 * p }] };
  });

  const size = intro.markSize;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }, rootStyle]} onLayout={onShown} accessibilityViewIsModal>
      <Pressable
        style={s.fill}
        onPress={skip}
        accessibilityRole="button"
        accessibilityLabel={t('DailyWise. Cargando.')}
        accessibilityHint={t('Toca para saltar la introducción.')}
      >
        {/* Centrado en la pantalla completa, igual que el splash nativo. */}
        <Animated.View style={[{ width: size, height: size }, markStyle]}>
          <Burst now={now} from={0} to={520} size={size} kind="arcs" color={c.primary} />
          <MarkD size={size} color={c.primary} />
          <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: FRAME.symbol.flameOrigin }, splashFlame]}>
            <MarkFlame size={size} />
          </Animated.View>
          <Ignite now={now} from={intro.flameAt} to={intro.flameAt + 350} size={size} />
          <Burst now={now} from={intro.flameAt + 50} to={intro.flameAt + 450} size={size} kind="rays" color={brand.flame} />
        </Animated.View>

        <View style={[StyleSheet.absoluteFill, s.word]} pointerEvents="none" importantForAccessibility="no-hide-descendants">
          <View style={s.letters}>
            {LETTERS.map((l, i) => (
              <Letter key={i} {...l} color={l.hop ? brand.flame : c.primary} now={now} />
            ))}
            <Animated.View style={[s.glint, glint]}>
              <Svg width={14} height={14} viewBox="0 0 14 14">
                <Path d="M7 0L8.8 5.2L14 7L8.8 8.8L7 14L5.2 8.8L0 7L5.2 5.2Z" fill={c.primary} />
              </Svg>
            </Animated.View>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
};

const s = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  word: { alignItems: 'center', justifyContent: 'center', transform: [{ translateX: WORD_X }] },
  letters: { flexDirection: 'row' },
  glint: { position: 'absolute', top: -8, right: 40 },
});
