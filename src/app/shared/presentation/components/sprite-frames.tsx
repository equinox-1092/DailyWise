import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { type ImageSourcePropType, PixelRatio, View } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useReduceMotion } from '@/app/shared/presentation/prefs';

/**
 * Hoja de cuadros: una imagen WebP con todos los cuadros en filas de `columns`. `ratio` es ancho / alto de un cuadro.
 * `more` es una segunda imagen del mismo tamaño, con los cuadros que no caben en la primera.
 */
export type FrameSheet = { source: ImageSourcePropType; more?: ImageSourcePropType; frames: number; columns: number; ratio: number };

type Props = {
  sheet: FrameSheet;
  height: number;
  /** Avance de la hoja, de 0 (primer cuadro) a 1 (último). */
  progress: SharedValue<number>;
  onReady?: () => void;
};

/** Ventana de un cuadro sobre la hoja, que se mueve debajo. No hace falta un reproductor de video. */
export const SpriteFrames = ({ sheet, height, progress, onReady }: Props) => {
  const { source, more, frames, columns, ratio } = sheet;
  const pages = more ? [source, more] : [source];
  const rows = Math.ceil(frames / pages.length / columns);
  const loaded = useRef(0);
  // En píxeles enteros: si no, el dibujo temblaría al pasar de un cuadro a otro.
  const h = PixelRatio.roundToNearestPixel(height);
  const w = PixelRatio.roundToNearestPixel(height * ratio);
  return (
    <View style={{ width: w, height: h, overflow: 'hidden' }}>
      {pages.map((image, page) => (
        <SpritePage
          key={page}
          {...{ image, page, frames, columns, rows, w, h, progress }}
          onLoad={() => {
            loaded.current += 1;
            if (loaded.current === pages.length) onReady?.();
          }}
        />
      ))}
    </View>
  );
};

type PageProps = { image: ImageSourcePropType; page: number; frames: number; columns: number; rows: number; w: number; h: number; progress: SharedValue<number>; onLoad: () => void };

/** Una imagen de la hoja: se ve solo mientras le toca a uno de sus cuadros. */
const SpritePage = ({ image, page, frames, columns, rows, w, h, progress, onLoad }: PageProps) => {
  const style = useAnimatedStyle(() => {
    const frame = Math.min(frames - 1, Math.max(0, Math.floor(progress.get() * frames)));
    const at = frame - page * columns * rows;
    const mine = at >= 0 && at < columns * rows;
    return { opacity: mine ? 1 : 0, transform: [{ translateX: mine ? -(at % columns) * w : 0 }, { translateY: mine ? -Math.floor(at / columns) * h : 0 }] };
  });
  return <Animated.Image source={image} fadeDuration={0} onLoad={onLoad} style={[{ position: 'absolute', width: w * columns, height: h * rows }, style]} />;
};

/** Reproduce la hoja una vez, cuando ya está decodificada, y se queda en el último cuadro. Con `still` o animaciones reducidas, solo ese. */
export const PlayOnce = ({ sheet, height, duration, still = false, onEnd }: { sheet: FrameSheet; height: number; duration: number; still?: boolean; onEnd?: () => void }) => {
  const reduce = useReduceMotion() || still;
  const [ready, setReady] = useState(false);
  const progress = useSharedValue(reduce ? 1 : 0);
  const ended = useEffectEvent(() => onEnd?.());
  useEffect(() => {
    if (reduce) progress.set(1);
    else if (ready) progress.set(withTiming(1, { duration, easing: Easing.linear }, (done) => done && scheduleOnRN(ended)));
  }, [progress, reduce, ready, duration]);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SpriteFrames sheet={sheet} height={height} progress={progress} onReady={() => setReady(true)} />
    </View>
  );
};
