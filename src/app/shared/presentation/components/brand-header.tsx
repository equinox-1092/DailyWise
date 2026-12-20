import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { t } from '@/app/shared/i18n';
import { brand, easeOut, motion, radius, space } from '@/app/shared/presentation/theme/tokens';
import { BrandLogo } from './brand-mark';
import { AppText } from './primitives';

const RINGS = 400; // lienzo de los círculos; su centro queda cerca de la esquina superior derecha

/**
 * Cabecera de acceso: degradado de marca, logo, frase y aire abajo (`room`) para la ilustración.
 * `compact` (con el teclado abierto): solo el logo y en qué modo estás, para dejar sitio al formulario.
 * La cabecera no cambia de alto: la hoja se desliza encima. `onCollapse` dice cuánto debe subir.
 */
export const BrandHeader = ({
  compact,
  mode,
  room,
  visible,
  onCollapse,
}: {
  compact: boolean;
  mode: string;
  room: number;
  /** Opacidad de lo que se oculta con el teclado (0 a 1). */
  visible: SharedValue<number>;
  onCollapse: (distance: number) => void;
}) => {
  const insets = useSafeAreaInsets();
  const copyStyle = useAnimatedStyle(() => ({ opacity: visible.get() }));
  return (
    <View style={[s.root, { paddingTop: insets.top + space.lg, paddingBottom: room }]}>
      <Svg width={RINGS} height={RINGS} style={s.rings} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {[104, 144, 192].map((r) => (
          <Circle key={r} cx={RINGS / 2} cy={RINGS / 2} r={r} stroke={brand.paper} strokeOpacity={0.1} fill="none" />
        ))}
      </Svg>
      <View style={s.brand}>
        <View style={s.tile}>
          <BrandLogo size={26} color={brand.teal} />
        </View>
        <AppText variant="title" color={brand.paper} style={{ flex: 1 }}>
          DailyWise
        </AppText>
        {compact && (
          <Animated.View entering={FadeIn.duration(motion.base)} exiting={FadeOut.duration(motion.fast)}>
            <AppText variant="label" color={brand.paper}>
              {mode}
            </AppText>
          </Animated.View>
        )}
      </View>
      <Animated.View
        onLayout={(e) => onCollapse(e.nativeEvent.layout.height + room - radius.hero)}
        accessibilityElementsHidden={compact}
        importantForAccessibility={compact ? 'no-hide-descendants' : 'auto'}
        style={copyStyle}
      >
        <Animated.View entering={FadeInDown.duration(motion.enter).easing(easeOut).withInitialValues({ opacity: 0, transform: [{ translateY: motion.shift }] })}>
          <AppText variant="hero" color={brand.paper} accessibilityRole="header" maxFontSizeMultiplier={1.2}>
            {t('Domina tus gastos')}
          </AppText>
          <AppText color={brand.paper} maxFontSizeMultiplier={1.3}>
            {t('Gasta con calma, ahorra más')}
          </AppText>
        </Animated.View>
      </Animated.View>
    </View>
  );
};

const s = StyleSheet.create({
  root: {
    paddingHorizontal: space.page,
    gap: space.lg,
    overflow: 'hidden',
    backgroundColor: brand.teal,
    backgroundImage: `linear-gradient(135deg, ${brand.teal} 0%, ${brand.tealDeep} 100%)`,
  },
  rings: { position: 'absolute', top: -150, right: -140 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tile: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: brand.paper, alignItems: 'center', justifyContent: 'center' },
});
