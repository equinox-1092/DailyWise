import Svg, { G, Path, Rect } from 'react-native-svg';
import { brand } from '@/app/shared/presentation/theme/tokens';

/**
 * Símbolo de DailyWise en vectores: una D con la llama dentro. Va en capas para poder animar cada pieza.
 * Los PNG del ícono y del splash se generan con estas mismas formas (assets/brand/generate-icons.py).
 */
const OUTER = 'M140,98.5 H256 A154,157.5 0 0 1 256,413.5 H140 A38,38 0 0 1 102,375.5 V136.5 A38,38 0 0 1 140,98.5 Z';
const HOLE = 'M157,154.6 H256 A98.7,101.4 0 0 1 256,357.4 H157 Z';
const FLAME =
  'M234.7,188.5 C251,193 268.3,211 268.3,232 C268.3,240 265.3,245 265.3,250 C265.3,254 267.5,256.6 271,256.6 C278,256.6 285,247 284.5,231 C296,241 303.7,257 303.7,274 C303.7,302 280,324.1 251.2,324.1 C222,324.1 199,301 199,272.5 C199,239 235,232 236.2,203 C236.2,198 235.7,193 234.7,188.5 Z';

/** Contornos de la D y su longitud, para dibujarla trazo a trazo. */
export const D_STROKES = [
  { d: OUTER, length: 1085 },
  { d: HOLE, length: 720 },
] as const;

/** `tile`: con el margen de la placa cuadrada. `symbol`: solo la D, hasta el borde. */
export const FRAME = {
  tile: { box: '0 0 512 512', flameOrigin: '49% 63%' },
  symbol: { box: '96 96 320 320', flameOrigin: '48% 71%' },
} as const;
export type Frame = keyof typeof FRAME;
type LayerProps = { size: number; frame?: Frame };

export const MarkTile = ({ size }: { size: number }) => (
  <Svg width={size} height={size} viewBox={FRAME.tile.box}>
    <Rect width={512} height={512} rx={118} fill={brand.teal} />
  </Svg>
);

export const MarkD = ({ size, frame = 'symbol', color }: LayerProps & { color: string }) => (
  <Svg width={size} height={size} viewBox={FRAME[frame].box}>
    <Path d={`${OUTER} ${HOLE}`} fill={color} fillRule="evenodd" />
  </Svg>
);

/** `core`: con el núcleo claro de las animaciones. El logo quieto no lo lleva. */
export const MarkFlame = ({ size, frame = 'symbol', core }: LayerProps & { core?: boolean }) => (
  <Svg width={size} height={size} viewBox={FRAME[frame].box}>
    <Path d={FLAME} fill={brand.flame} />
    {core && (
      <G transform="translate(251 320) scale(0.5) translate(-251 -324)">
        <Path d={FLAME} fill={brand.glow} />
      </G>
    )}
  </Svg>
);

/** D con la llama dentro, sin placa: para cabeceras. */
export const BrandLogo = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox={FRAME.symbol.box} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Path d={`${OUTER} ${HOLE}`} fill={color} fillRule="evenodd" />
    <Path d={FLAME} fill={brand.flame} />
  </Svg>
);
