import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { brand, easeOut, motion, space } from '@/app/shared/presentation/theme/tokens';
import { BrandLogo } from './brand-mark';
import { AppText } from './primitives';

const CURVE = 28;

/** Cabecera de marca: degradado verde azulado con borde curvo, logo y una frase. La moneda y la llama van de fondo. */
export const BrandHeader = ({ height, phrase }: { height: number; phrase: string }) => {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const h = height;
  return (
    <Animated.View entering={FadeIn.duration(motion.enter)} style={{ height }}>
      <Svg width={width} height={h} style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Defs>
          <LinearGradient id="brandHeader" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={brand.teal} />
            <Stop offset="1" stopColor={brand.tealDeep} />
          </LinearGradient>
        </Defs>
        <Path d={`M0,0 H${width} V${h} Q${width / 2},${h - CURVE * 2} 0,${h} Z`} fill="url(#brandHeader)" />
        <Circle cx={width * 0.92} cy={h * 0.3} r={h * 0.42} fill={brand.paper} opacity={0.07} />
        <G transform={`translate(${width - 92} ${h - 128})`}>
          <Path d="M30,80 C24,66 32,54 42,46 C46,40 46,34 44,28 C58,36 64,52 58,66 C56,72 54,76 54,80 Z" fill={brand.flame} opacity={0.9} />
          <Path d="M37,80 C34,70 40,62 46,58 C49,55 50,51 50,48 C56,56 57,66 53,74 C52,77 51,79 51,80 Z" fill={brand.glow} />
        </G>
      </Svg>
      <Animated.View
        entering={FadeInDown.duration(motion.enter).delay(motion.stagger).easing(easeOut)}
        style={[s.copy, { paddingTop: insets.top + space.lg }]}
      >
        <View style={s.brand} accessible accessibilityRole="header" accessibilityLabel="DailyWise">
          <BrandLogo size={36} color={brand.paper} hole={brand.teal} />
          <AppText variant="title" color={brand.paper}>
            DailyWise
          </AppText>
        </View>
        <AppText variant="headline" color={brand.paper} style={s.phrase}>
          {phrase}
        </AppText>
      </Animated.View>
    </Animated.View>
  );
};

const s = StyleSheet.create({
  copy: { paddingHorizontal: space.page, gap: space.md },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  phrase: { maxWidth: 260 },
});
