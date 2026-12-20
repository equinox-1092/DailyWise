import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { t } from '@/app/shared/i18n';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { brand, loader, motion, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { D_STROKES, FRAME, type Frame, MarkD, MarkFlame, MarkTile } from './brand-mark';
import { AppText } from './primitives';

/*
 * Animaciones de marca. Cada una es una sola línea de tiempo (un valor en ms, lineal) de la que sale el
 * estado de todas las piezas: no hay temporizadores que se desfasen, y saltarla es ir al último valor.
 */

/** Avance de 0 a 1 entre dos instantes, con salida suave. */
export const seg = (now: number, from: number, to: number) => {
  'worklet';
  const k = Math.min(1, Math.max(0, (now - from) / (to - from)));
  return 1 - (1 - k) ** 4;
};
/** Igual, pero se pasa un poco y vuelve. */
export const pop = (now: number, from: number, to: number) => {
  'worklet';
  const k = Math.min(1, Math.max(0, (now - from) / (to - from))) - 1;
  return 1 + 2.6 * k ** 3 + 1.6 * k ** 2;
};
/** Sube y baja: 0, 1, 0. */
export const bump = (now: number, from: number, to: number) => {
  'worklet';
  return Math.sin(Math.PI * Math.min(1, Math.max(0, (now - from) / (to - from))));
};

type Timed = { now: SharedValue<number>; from: number; to: number };

/** Llama que nace de su base. */
export const Ignite = ({ now, from, to, size, frame = 'symbol' }: Timed & { size: number; frame?: Frame }) => {
  const style = useAnimatedStyle(() => ({
    opacity: seg(now.get(), from, from + 80),
    transform: [{ scale: 0.25 + 0.75 * pop(now.get(), from, to) }],
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: FRAME[frame].flameOrigin }, style]}>
      <MarkFlame size={size} frame={frame} core />
    </Animated.View>
  );
};

const RAYS = 'M50 22V13 M66 27L71 19 M78 40L87 36 M34 27L29 19 M22 40L13 36 M79 58H88 M21 58H12';
const ARCS = 'M36 6A46 46 0 0 1 64 6 M83 18A46 46 0 0 1 94 36 M94 64A46 46 0 0 1 83 82 M64 94A46 46 0 0 1 36 94 M17 82A46 46 0 0 1 6 64 M6 36A46 46 0 0 1 17 18';

/** Trazos que se abren desde el centro y se apagan: rayos de la llama o arcos alrededor de la pieza. */
export const Burst = ({ now, from, to, size, kind, color }: Timed & { size: number; kind: 'rays' | 'arcs'; color: string }) => {
  // Los arcos rodean la pieza: lienzo más grande que ella, centrado (Android recorta lo que sale del Svg).
  const canvas = kind === 'arcs' ? size * 1.5 : size;
  const offset = (size - canvas) / 2;
  const style = useAnimatedStyle(() => ({
    opacity: bump(now.get(), from, to),
    transform: [{ scale: 0.7 + 0.3 * seg(now.get(), from, to) }],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', left: offset, top: offset }, style]}>
      <Svg width={canvas} height={canvas} viewBox="0 0 100 100">
        <Path d={kind === 'rays' ? RAYS : ARCS} stroke={color} strokeWidth={kind === 'rays' ? 2.6 : 1.6} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
  );
};

/** Pone en marcha la línea de tiempo. Con animaciones reducidas queda quieta en `still`. */
const useTimeline = (total: number, still: number, loop = false) => {
  const reduce = useReduceMotion();
  const now = useSharedValue(reduce ? still : 0);
  useEffect(() => {
    if (reduce) {
      now.set(still);
      return;
    }
    now.set(0);
    const run = withTiming(total, { duration: total, easing: Easing.linear });
    now.set(loop ? withRepeat(run, -1) : run);
  }, [now, reduce, total, still, loop]);
  return now;
};

/** Animación de carga: crece la placa, aparece la D y se enciende la llama. Se repite mientras dure la espera. */
export const BrandLoader = ({ size = loader.size }: { size?: number }) => {
  const c = useTheme();
  const now = useTimeline(loader.total, loader.rest, true);
  const tile = useAnimatedStyle(() => {
    const n = now.get();
    const squash = 0.07 * bump(n, 260, 480);
    const out = seg(n, loader.rest, loader.total);
    const scale = (0.3 + 0.7 * pop(n, 0, 420)) * (1 - 0.1 * out);
    return { opacity: seg(n, 0, 120) * (1 - out), transform: [{ scaleX: scale * (1 + squash) }, { scaleY: scale * (1 - squash) }] };
  });
  const letter = useAnimatedStyle(() => ({
    opacity: seg(now.get(), 480, 620),
    transform: [{ scale: 0.8 + 0.2 * pop(now.get(), 480, 760) }],
  }));
  return (
    <View style={{ width: size, height: size }}>
      <Burst now={now} from={80} to={620} size={size} kind="arcs" color={c.primary} />
      <Animated.View style={[StyleSheet.absoluteFill, tile]}>
        <MarkTile size={size} />
        <Animated.View style={[StyleSheet.absoluteFill, letter]}>
          <MarkD size={size} frame="tile" color={brand.paper} />
        </Animated.View>
        <Ignite now={now} from={820} to={1200} size={size} frame="tile" />
        <Burst now={now} from={860} to={1320} size={size} kind="rays" color={brand.flame} />
      </Animated.View>
    </View>
  );
};

/**
 * Espera dentro de una pantalla. Casi todas las lecturas tardan milisegundos: la animación solo aparece si
 * la espera se nota, para que no parpadee. `height` reserva el sitio del contenido.
 */
export const Loading = ({ height }: { height: number }) => (
  <View accessible accessibilityRole="progressbar" accessibilityLabel={t('Cargando')} style={[s.center, { height }]}>
    <Animated.View entering={FadeIn.duration(motion.base).delay(loader.showAfter)}>
      <BrandLoader size={Math.min(72, height * 0.6)} />
    </Animated.View>
  </View>
);

/** Espera que bloquea la pantalla (entrar, restaurar un respaldo). Tampoco aparece si termina enseguida. */
export const LoadingOverlay = ({ visible, label }: { visible: boolean; label: string }) => {
  const c = useTheme();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setShown(true), loader.showAfter);
    return () => {
      clearTimeout(timer);
      setShown(false);
    };
  }, [visible]);
  if (!shown) return null;
  return (
    // Atrás no hace nada: la operación ya está en marcha.
    <Modal visible transparent animationType="fade" onRequestClose={() => undefined} statusBarTranslucent navigationBarTranslucent>
      <View accessibilityViewIsModal accessibilityLiveRegion="polite" style={[s.center, s.overlay, { backgroundColor: c.bg }]}>
        <BrandLoader />
        <AppText variant="heading">{label}</AppText>
      </View>
    </Modal>
  );
};

const AnimatedPath = Animated.createAnimatedComponent(Path);

const Stroke = ({ now, d, length, from, to }: Timed & { d: string; length: number }) => {
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - seg(now.get(), from, to)) }));
  return <AnimatedPath d={d} stroke={brand.paper} strokeWidth={6} strokeDasharray={length} fill="none" animatedProps={props} />;
};

const DRAW_MS = 1800;

/** El logo se dibuja solo, una vez: trazo, relleno y llama. Para el momento en que la cuenta queda creada. */
export const BrandDraw = ({ size = 112 }: { size?: number }) => {
  const now = useTimeline(DRAW_MS, DRAW_MS);
  const fill = useAnimatedStyle(() => ({
    opacity: seg(now.get(), 750, 950),
    transform: [{ scale: 1 + 0.06 * bump(now.get(), 750, 1050) }],
  }));
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <MarkTile size={size} />
      <Svg width={size} height={size} viewBox={FRAME.tile.box} style={StyleSheet.absoluteFill}>
        {D_STROKES.map((stroke, i) => (
          <Stroke key={stroke.d} now={now} from={150 + i * 150} to={1000 + i * 150} {...stroke} />
        ))}
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, fill]}>
        <MarkD size={size} frame="tile" color={brand.paper} />
      </Animated.View>
      <Ignite now={now} from={1100} to={1500} size={size} frame="tile" />
      <Burst now={now} from={1150} to={1650} size={size} kind="rays" color={brand.flame} />
    </View>
  );
};

const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, gap: space.xl, padding: space.xl },
});
