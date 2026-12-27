import { useEffect, useEffectEvent, useState } from 'react';
import { type ImageSourcePropType, PixelRatio, View } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useReduceMotion } from '@/app/shared/presentation/prefs';

/** Hoja de cuadros: una sola imagen WebP con todos los cuadros en filas de `columns`. `ratio` es ancho / alto de un cuadro. */
export type FrameSheet = { source: ImageSourcePropType; frames: number; columns: number; ratio: number };

type Props = {
  sheet: FrameSheet;
  height: number;
  /** Avance de la hoja, de 0 (primer cuadro) a 1 (último). */
  progress: SharedValue<number>;
  onReady?: () => void;
};

/** Ventana de un cuadro sobre la hoja, que se mueve debajo. No hace falta un reproductor de video. */
export const SpriteFrames = ({ sheet, height, progress, onReady }: Props) => {
  const { source, frames, columns, ratio } = sheet;
  // En píxeles enteros: si no, el dibujo temblaría al pasar de un cuadro a otro.
  const h = PixelRatio.roundToNearestPixel(height);
  const w = PixelRatio.roundToNearestPixel(height * ratio);
  const style = useAnimatedStyle(() => {
    const frame = Math.min(frames - 1, Math.max(0, Math.floor(progress.get() * frames)));
    return { transform: [{ translateX: -(frame % columns) * w }, { translateY: -Math.floor(frame / columns) * h }] };
  });
  return (
    <View style={{ width: w, height: h, overflow: 'hidden' }}>
      <Animated.Image source={source} fadeDuration={0} onLoad={onReady} style={[{ width: w * columns, height: h * Math.ceil(frames / columns) }, style]} />
    </View>
  );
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
