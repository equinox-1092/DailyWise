import { Image, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { SpriteFrames } from './sprite-frames';

/*
 * Logo en relieve: una placa quieta (`badge.webp`, sin llama) y, encima, solo el hueco de la D animado cuadro
 * a cuadro. Los cuadros salen de un video y van en una hoja WebP: no hace falta un reproductor.
 */
const PLATE = require('../../../../../assets/images/badge.webp');
/** Sitio de la llama dentro de la placa, como fracción de su lado. */
const CELL = { x: 114 / 368, y: 113 / 368, size: 144 / 368 } as const;

/** `ignite`: del hueco vacío a la llama encendida. `loop`: la llama se mece y vuelve a su primer cuadro. */
const SHEETS = {
  ignite: { source: require('../../../../../assets/images/badge-flame-ignite.webp'), frames: 32, columns: 8, ratio: 1 },
  loop: { source: require('../../../../../assets/images/badge-flame-loop.webp'), frames: 78, columns: 8, ratio: 1 },
} as const;

type Props = {
  size: number;
  sheet: keyof typeof SHEETS;
  /** Avance de la hoja, de 0 (primer cuadro) a 1 (último). */
  progress: SharedValue<number>;
  /** La placa ya está decodificada y se ve. */
  onReady?: () => void;
};

export const BrandBadge = ({ size, sheet, progress, onReady }: Props) => (
  <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Image source={PLATE} fadeDuration={0} onLoadEnd={onReady} style={{ width: size, height: size }} />
    <View style={{ position: 'absolute', left: size * CELL.x, top: size * CELL.y }}>
      <SpriteFrames sheet={SHEETS[sheet]} height={size * CELL.size} progress={progress} />
    </View>
  </View>
);
