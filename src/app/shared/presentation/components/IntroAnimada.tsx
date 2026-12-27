import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, ReduceMotion, type SharedValue, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { t } from '@/app/shared/i18n';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { brand, easeOut, intro, type, useTheme } from '@/app/shared/presentation/theme/tokens';
import { BrandBadge } from './brand-badge';
import { BrandLogo } from './brand-mark';
import { bump, pop, seg } from './brand-motion';

/** Radio del hueco del anillo verde sin ampliar. Hasta que se abre, lo tapa un punto del mismo color. */
const HOLE = 10;
/** Lado del logo plano para que su D caiga justo sobre la de la placa. */
const FLAT = intro.markSize * 0.61;
/** Si la placa no avisa que ya se ve, la intro empieza igual. */
const START_ANYWAY = 1000;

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
  at: i < 5 ? intro.textAt + i * 35 : intro.wiseAt + (i - 5) * 45,
}));

/**
 * Introducción de marca, solo de presentación: no sabe qué se carga ni adónde se va.
 * - `ready`: la carga (base de datos y sesión) terminó. Se espera sin bucles: el logo queda quieto.
 * - `onShown`: el primer cuadro ya está en pantalla; momento de ocultar el splash nativo.
 * - `onDone`: el círculo terminó de abrirse; la pantalla de debajo ya es la siguiente.
 * El logo crece y se enciende, el verde de la marca sale de él y cubre la pantalla, aparece el nombre y un círculo se
 * abre sobre la app. Todo con opacity y transform en el hilo de UI, desde una sola línea de tiempo (`now`, en ms).
 */
export const IntroAnimada = ({ ready, onShown, onDone }: { ready: boolean; onShown: () => void; onDone: () => void }) => {
  const c = useTheme();
  const reduceMotion = useReduceMotion();
  const { width, height } = useWindowDimensions();
  /** Radio que cubre la pantalla desde el centro, con margen para las barras del sistema. */
  const reach = Math.ceil(Math.hypot(width, height) * 0.6);
  const now = useSharedValue<number>(reduceMotion ? intro.total : 0);
  const open = useSharedValue(0);
  const fade = useSharedValue(1);
  const [covered, setCovered] = useState(reduceMotion);
  const [played, setPlayed] = useState(false);
  const started = useRef(false);
  const leaving = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  // Empieza cuando ya se ve: en un teléfono lento, contar desde el montaje se comería el principio.
  const begin = useCallback(() => {
    if (started.current) return;
    started.current = true;
    if (!reduceMotion) now.set(withTiming(intro.total, { duration: intro.total, easing: Easing.linear }));
    timers.current.push(
      setTimeout(() => setCovered(true), intro.coverAt + intro.coverMs / 2),
      setTimeout(() => setPlayed(true), reduceMotion ? intro.reducedHold : intro.hold),
    );
  }, [now, reduceMotion]);
  useEffect(() => {
    const pending = timers.current;
    pending.push(setTimeout(begin, START_ANYWAY));
    return () => pending.forEach(clearTimeout);
  }, [begin]);

  // Sale en cuanto la secuencia terminó (o se saltó) y la carga está lista; ni antes ni más tarde.
  useEffect(() => {
    if (!played || !ready || leaving.current) return;
    leaving.current = true;
    // Con "reducir movimiento" no se abre el círculo: un fundido, que no desplaza nada.
    if (reduceMotion) fade.set(withTiming(0, { duration: intro.exitMs, easing: easeOut, reduceMotion: ReduceMotion.Never }));
    else open.set(withTiming(1, { duration: intro.exitMs, easing: Easing.inOut(Easing.cubic) }));
    // Sin limpieza: si el padre se vuelve a pintar a mitad de la salida, el aviso igual debe llegar.
    setTimeout(() => done.current(), intro.exitMs);
  }, [played, ready, reduceMotion, fade, open]);

  const skip = () => {
    // Asignar un valor fijo cancela la animación en curso: queda el logo final, quieto.
    started.current = true;
    now.set(intro.total);
    setCovered(true);
    setPlayed(true);
  };

  const coverEnd = intro.coverAt + intro.coverMs;
  const rootStyle = useAnimatedStyle(() => ({ opacity: fade.get() }));
  // Con todo en verde, el fondo de atrás se va: por el círculo se tiene que ver la app.
  const back = useAnimatedStyle(() => ({ opacity: now.get() < coverEnd ? 1 : 0 }));
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: seg(now.get(), intro.coverAt, coverEnd) * (1 + (reach / HOLE - 1) * open.get()) }] }));
  const plug = useAnimatedStyle(() => ({ opacity: now.get() > intro.coverAt && open.get() === 0 ? 1 : 0 }));
  // Se borran mientras el círculo aún es pequeño.
  const content = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - open.get() * 8) }));
  // Empieza al tamaño del splash nativo: sin salto.
  const mark = useAnimatedStyle(() => ({ transform: [{ scale: intro.startScale + (1 - intro.startScale) * pop(now.get(), 0, 400) }] }));
  // La D plana aparece sobre la de la placa y recién entonces la placa se funde con el verde: la D nunca se atenúa.
  const flat = useAnimatedStyle(() => ({ opacity: seg(now.get(), intro.coverAt + 50, intro.coverAt + 250) }));
  const plate = useAnimatedStyle(() => ({ opacity: 1 - seg(now.get(), intro.coverAt + 200, coverEnd) }));
  const flame = useDerivedValue(() => Math.min(1, Math.max(0, (now.get() - intro.flameAt) / intro.flameMs)));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, rootStyle]} accessibilityViewIsModal>
      {covered && <StatusBar style="light" />}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }, back]} />
      <Pressable
        style={s.fill}
        onPress={skip}
        accessibilityRole="button"
        accessibilityLabel={t('DailyWise. Cargando.')}
        accessibilityHint={t('Toca para saltar la introducción.')}
      >
        {/* Centrado en la pantalla completa, igual que el splash nativo. */}
        <View style={[StyleSheet.absoluteFill, s.center]} pointerEvents="none">
          <Animated.View style={[s.shape, { width: 2 * reach, height: 2 * reach, borderRadius: reach, borderWidth: reach - HOLE, borderColor: c.scene }, ring]} />
          <Animated.View style={[s.shape, s.plug, { backgroundColor: c.scene }, plug]} />
          <Animated.View style={[s.center, content]}>
            <Animated.View style={[s.mark, s.center, mark]}>
              <Animated.View style={plate}>
                <BrandBadge
                  size={intro.markSize}
                  sheet="ignite"
                  progress={flame}
                  onReady={() => {
                    onShown();
                    begin();
                  }}
                />
              </Animated.View>
              <Animated.View style={[s.shape, flat]}>
                <BrandLogo size={FLAT} color={c.onScene} />
              </Animated.View>
            </Animated.View>
            <View style={s.word} importantForAccessibility="no-hide-descendants">
              {LETTERS.map((l, i) => (
                <Letter key={i} {...l} color={l.hop ? brand.flame : c.onScene} now={now} />
              ))}
            </View>
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  );
};

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  shape: { position: 'absolute' },
  plug: { width: 2 * HOLE + 4, height: 2 * HOLE + 4, borderRadius: HOLE + 2 },
  mark: { width: intro.markSize, height: intro.markSize },
  word: { position: 'absolute', flexDirection: 'row', transform: [{ translateY: intro.wordY }] },
});
