import { Image, PixelRatio, StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

/*
 * Logo en relieve: una placa quieta (`badge.webp`, sin llama) y, encima, solo el hueco de la D animado cuadro
 * a cuadro. Los cuadros salen de un video y van en una hoja WebP: no hace falta un reproductor.
 */
const PLATE = require('../../../../../assets/images/badge.webp');
/** Sitio de la llama dentro de la placa, como fracción de su lado. */
const CELL = { x: 114 / 368, y: 113 / 368, size: 144 / 368 } as const;
const COLUMNS = 8;

/** `ignite`: del hueco vacío a la llama encendida. `loop`: la llama se mece y vuelve a su primer cuadro. */
const SHEETS = {
  ignite: { source: require('../../../../../assets/images/badge-flame-ignite.webp'), frames: 32 },
  loop: { source: require('../../../../../assets/images/badge-flame-loop.webp'), frames: 78 },
} as const;

type Props = {
  size: number;
  sheet: keyof typeof SHEETS;
  /** Avance de la hoja, de 0 (primer cuadro) a 1 (último). */
  progress: SharedValue<number>;
  /** La placa ya está decodificada y se ve. */
  onReady?: () => void;
};

export const BrandBadge = ({ size, sheet, progress, onReady }: Props) => {
  const { source, frames } = SHEETS[sheet];
  // En píxeles enteros: si no, la llama temblaría al pasar de un cuadro a otro.
  const cell = PixelRatio.roundToNearestPixel(size * CELL.size);
  const style = useAnimatedStyle(() => {
    const frame = Math.min(frames - 1, Math.max(0, Math.floor(progress.get() * frames)));
    return { transform: [{ translateX: -(frame % COLUMNS) * cell }, { translateY: -Math.floor(frame / COLUMNS) * cell }] };
  });
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={PLATE} fadeDuration={0} onLoadEnd={onReady} style={{ width: size, height: size }} />
      <View style={[s.window, { left: size * CELL.x, top: size * CELL.y, width: cell, height: cell }]}>
        <Animated.Image source={source} fadeDuration={0} style={[{ width: cell * COLUMNS, height: cell * Math.ceil(frames / COLUMNS) }, style]} />
      </View>
    </View>
  );
};

const s = StyleSheet.create({ window: { position: 'absolute', overflow: 'hidden' } });
