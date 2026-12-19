import { StyleSheet, View } from 'react-native';
import Svg, { Ellipse, G, Path, Rect } from 'react-native-svg';
import { brand } from '@/app/shared/presentation/theme/tokens';

/**
 * Símbolo de DailyWise en vectores (D blanca, llama naranja, pila de monedas), redibujado del PNG
 * de marca. Va en capas para poder animar la llama sola: fondo + D, llama, pila encima.
 * Los PNG del ícono y del splash se generan con estas mismas formas.
 */
const VIEWBOX = '0 0 512 512';
const STROKE = { stroke: brand.teal, strokeWidth: 14, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

const D = 'M119,116 Q119,104 131,104 L252,104 C350,104 426,174 426,258 C426,342 350,412 252,412 L131,412 Q119,412 119,400 Z';
const FLAME_OUTER =
  'M178,302 C154,258 172,208 216,180 C246,160 254,134 242,108 C292,132 318,182 306,230 C322,220 334,206 340,190 C364,228 356,276 326,302 Z';
const FLAME_INNER = 'M194,302 C182,262 200,224 238,202 C262,188 272,168 270,142 C298,178 304,226 290,262 C284,280 284,292 288,302 Z';
const FLAME_CURL = 'M288,300 C280,272 292,244 306,232';
const STACK_BODY = 'M168,300 L168,356 C168,384 204,396 253,396 C302,396 338,384 338,356 L338,300 Z';
const STACK_LINE = 'M168,338 C196,356 310,356 338,338';
const STEM = 'M172,316 C158,336 154,372 156,406';

/** Punto donde la llama nace de la pila: origen de su pulso. */
export const FLAME_ORIGIN = '49% 59%';

type LayerProps = { size: number };

export const MarkTile = ({ size }: LayerProps) => (
  <Svg width={size} height={size} viewBox={VIEWBOX}>
    <Rect width={512} height={512} rx={112} fill={brand.teal} />
    <Path d={D} fill={brand.paper} />
  </Svg>
);

/** `glow`: solo el núcleo, en amarillo claro, para el destello al encenderse. */
export const MarkFlame = ({ size, glow }: LayerProps & { glow?: boolean }) => (
  <Svg width={size} height={size} viewBox={VIEWBOX}>
    {glow ? (
      <Path d={FLAME_INNER} fill={brand.glow} />
    ) : (
      <G {...STROKE}>
        <Path d={FLAME_OUTER} fill={brand.paper} />
        <Path d={FLAME_INNER} fill={brand.flame} stroke="none" />
        <Path d={FLAME_CURL} fill="none" />
      </G>
    )}
  </Svg>
);

export const MarkStack = ({ size }: LayerProps) => (
  <Svg width={size} height={size} viewBox={VIEWBOX}>
    <G {...STROKE}>
      <Path d={STACK_BODY} fill={brand.paper} />
      <Ellipse cx={253} cy={300} rx={85} ry={17} fill={brand.paper} />
      <Path d={STACK_LINE} fill="none" />
      <Path d={STEM} fill="none" />
    </G>
  </Svg>
);

/** Símbolo completo y estático. */
export const BrandMark = ({ size }: LayerProps) => (
  <View style={{ width: size, height: size }} accessibilityRole="image" accessibilityLabel="DailyWise">
    <MarkTile size={size} />
    <View style={StyleSheet.absoluteFill}>
      <MarkFlame size={size} />
    </View>
    <View style={StyleSheet.absoluteFill}>
      <MarkStack size={size} />
    </View>
  </View>
);

/** D con la llama dentro, sin placa: para cabeceras. `hole` es el color del fondo donde va. */
export const BrandLogo = ({ size, color, hole }: LayerProps & { color: string; hole: string }) => (
  <Svg width={size} height={size} viewBox="96 82 352 352" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Path d={D} fill={color} />
    <Path d="M194,180 L248,180 C304,180 344,212 344,258 C344,304 304,336 248,336 L194,336 Z" fill={hole} />
    <G transform="translate(260 262) scale(0.82) translate(-243 -222)">
      <Path d={FLAME_INNER} fill={brand.flame} />
    </G>
  </Svg>
);
