import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Polyline, Rect, Stop } from 'react-native-svg';
import { brand, easeOut, layout, motion, space, type } from '@/app/shared/presentation/theme/tokens';
import { BrandMark } from './brand-mark';

/**
 * Cabecera de marca: degradado verde azulado con borde inferior ondulado, logo, una frase
 * y una ilustración propia (monedas, llama de racha, gráfico que sube). Todo vectorial.
 * El borde ondulado asoma por encima de la hoja que se superpone (layout.sheetOverlap).
 */
export const BrandHeader = ({ height, phrase }: { height: number; phrase: string }) => {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const art = Math.min(150, width * 0.36);
  const h = height;
  const edge = `M0,0 H${width} V${h - layout.sheetOverlap} C${width * 0.7},${h - 74} ${width * 0.32},${h + 8} 0,${h - 40} Z`;
  return (
    <Animated.View entering={FadeIn.duration(motion.enter)} style={{ height }} accessibilityRole="header">
      <Svg width={width} height={h} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="brandHeader" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={brand.teal} />
            <Stop offset="1" stopColor={brand.tealDeep} />
          </LinearGradient>
        </Defs>
        <Path d={edge} fill="url(#brandHeader)" />
        {/* Formas suaves: dan profundidad sin competir con el texto. */}
        <Circle cx={width * 0.9} cy={h * 0.12} r={h * 0.5} fill={brand.paper} opacity={0.06} />
        <Circle cx={width * 0.06} cy={h * 0.82} r={h * 0.28} fill={brand.paper} opacity={0.05} />
      </Svg>
      <View style={[s.row, { paddingTop: insets.top + space.lg }]}>
        <Animated.View entering={FadeInDown.duration(motion.enter).delay(motion.stagger).easing(easeOut)} style={s.copy}>
          <View style={s.brand} accessible accessibilityLabel="DailyWise">
            <BrandMark size={40} />
            <Text style={[type.title, s.word, { color: brand.paper }]}>
              Daily<Text style={{ color: brand.flame }}>Wise</Text>
            </Text>
          </View>
          <Text style={[type.body, s.phrase]}>{phrase}</Text>
        </Animated.View>
        <Animated.View entering={FadeIn.duration(motion.enter).delay(motion.stagger * 2)}>
          <HeaderArt size={art} />
        </Animated.View>
      </View>
    </Animated.View>
  );
};

/** Ilustración: pila de monedas con la llama de racha y un gráfico que sube. Decorativa. */
const HeaderArt = ({ size }: { size: number }) => (
  <Svg width={size} height={size * 0.86} viewBox="0 0 160 138" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {/* Gráfico ascendente */}
    <G fill={brand.paper}>
      <Rect x={84} y={86} width={16} height={36} rx={4} opacity={0.55} />
      <Rect x={108} y={66} width={16} height={56} rx={4} opacity={0.7} />
      <Rect x={132} y={42} width={16} height={80} rx={4} opacity={0.9} />
    </G>
    <Polyline points="70,92 96,70 118,78 150,30" fill="none" stroke={brand.flame} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M136,28 L152,26 L150,42" fill="none" stroke={brand.flame} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
    {/* Monedas */}
    <G stroke={brand.tealDeep} strokeWidth={3}>
      <Rect x={14} y={104} width={56} height={18} rx={9} fill={brand.flame} />
      <Rect x={14} y={90} width={56} height={18} rx={9} fill={brand.flame} />
      <Ellipse cx={42} cy={90} rx={28} ry={8} fill={brand.glow} />
    </G>
    {/* Llama de racha sobre las monedas */}
    <Path d="M30,80 C24,66 32,54 42,46 C46,40 46,34 44,28 C58,36 64,52 58,66 C56,72 54,76 54,80 Z" fill={brand.flame} />
    <Path d="M37,80 C34,70 40,62 46,58 C49,55 50,51 50,48 C56,56 57,66 53,74 C52,77 51,79 51,80 Z" fill={brand.glow} />
  </Svg>
);

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: space.xl, gap: space.md },
  copy: { flex: 1, gap: space.sm },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  word: { fontWeight: '800' },
  phrase: { color: brand.paper, opacity: 0.92 },
});
