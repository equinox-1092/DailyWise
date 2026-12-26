import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { t } from '@/app/shared/i18n';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { loader, motion, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { BrandBadge } from './brand-badge';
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

/** Lleva la línea de tiempo de 0 a `total`. Con animaciones reducidas queda quieta en `still`. */
const useTimeline = (total: number, still: number, duration = total, loop = false) => {
  const reduce = useReduceMotion();
  const now = useSharedValue(reduce ? still : 0);
  useEffect(() => {
    if (reduce) {
      now.set(still);
      return;
    }
    now.set(0);
    const run = withTiming(total, { duration, easing: Easing.linear });
    now.set(loop ? withRepeat(run, -1) : run);
  }, [now, reduce, total, still, duration, loop]);
  return now;
};

/** Animación de carga: el logo quieto y su llama meciéndose, sin cortes, mientras dure la espera. */
export const BrandLoader = ({ size = loader.size }: { size?: number }) => {
  const progress = useTimeline(1, 0, loader.loopMs, true);
  return <BrandBadge size={size} sheet="loop" progress={progress} />;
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

/** El logo enciende su llama, una vez. Para el momento en que la cuenta queda creada. */
export const BrandIgnite = ({ size = loader.size }: { size?: number }) => {
  const progress = useTimeline(1, 1, loader.igniteMs);
  return <BrandBadge size={size} sheet="ignite" progress={progress} />;
};

const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, gap: space.xl, padding: space.xl },
});
