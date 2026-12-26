import { type ReactNode, useEffect } from 'react';
import { type DimensionValue, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { t } from '@/app/shared/i18n';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { loader, motion, radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { Card, Row } from './primitives';

const Bone = ({ w, h, round = radius.sm }: { w: DimensionValue; h: number; round?: number }) => (
  <View style={{ width: w, height: h, borderRadius: round, backgroundColor: useTheme().surfaceAlt }} />
);

/** Ícono, dos líneas y un monto: casi todas las listas de la app. */
const Item = ({ first = '60%' }: { first?: DimensionValue }) => (
  <Row gap={space.md}>
    <Bone w={40} h={40} round={radius.pill} />
    <View style={s.lines}>
      <Bone w={first} h={16} />
      <Bone w="40%" h={12} />
    </View>
    <Bone w={72} h={16} />
  </Row>
);
const Title = () => <Bone w="35%" h={18} />;
const Tile = () => (
  <Card style={s.tile}>
    <Bone w={40} h={40} round={radius.md} />
    <Bone w="70%" h={18} />
    <Bone w="50%" h={12} />
  </Card>
);

/** Piezas con la forma y el alto de lo que van a reemplazar. */
const PARTS = {
  item: () => (
    <Card>
      <Item />
    </Card>
  ),
  row: () => (
    <Card style={s.compact}>
      <Item first="50%" />
    </Card>
  ),
  group: () => (
    <Card style={s.group}>
      <Item />
      <Item first="45%" />
      <Item first="70%" />
    </Card>
  ),
  title: Title,
  button: () => <Bone w="100%" h={TOUCH} round={radius.md} />,
  total: () => (
    <Card>
      <Bone w="40%" h={16} />
      <Bone w="55%" h={32} />
    </Card>
  ),
  progress: () => (
    <Card>
      <Row gap={space.md}>
        <Bone w={40} h={40} round={radius.md} />
        <View style={s.lines}>
          <Bone w="55%" h={16} />
          <Bone w="35%" h={12} />
        </View>
      </Row>
      <Bone w="100%" h={8} round={radius.pill} />
      <Bone w="100%" h={TOUCH} round={radius.md} />
    </Card>
  ),
  robot: () => (
    <Row gap={space.md}>
      <Bone w={91} h={112} round={radius.lg} />
      <View style={s.lines}>
        <Bone w="100%" h={56} round={radius.lg} />
      </View>
    </Row>
  ),
  today: () => (
    <Card>
      <Bone w="45%" h={18} />
      <Bone w="60%" h={40} />
      <Bone w="100%" h={8} round={radius.pill} />
      <Bone w="100%" h={TOUCH} round={radius.md} />
      <Bone w="100%" h={TOUCH} round={radius.md} />
    </Card>
  ),
  tiles: () => (
    <Row gap={space.md}>
      <Tile />
      <Tile />
    </Row>
  ),
  bars: () => (
    <Card>
      <Bone w="40%" h={16} />
      <Bone w="55%" h={32} />
      <View style={s.bars}>
        {[48, 88, 32, 104, 64, 40, 76].map((h, i) => (
          <Bone key={i} w={24} h={h} />
        ))}
      </View>
    </Card>
  ),
  flame: () => (
    <Card style={s.flame}>
      <Bone w={84} h={120} round={radius.lg} />
      <Bone w="45%" h={32} />
      <Bone w="35%" h={24} round={radius.pill} />
    </Card>
  ),
  field: () => (
    <View style={{ gap: space.sm }}>
      <Bone w="30%" h={14} />
      <Bone w="100%" h={56} round={radius.md} />
    </View>
  ),
} satisfies Record<string, () => ReactNode>;

export type SkeletonPart = keyof typeof PARTS;

/**
 * Silueta de lo que está por llegar, con su misma forma: al cargar nada salta de sitio. Casi todas las lecturas tardan
 * milisegundos, así que solo aparece si la espera se nota. Nace quieta y late, entera y con una sola animación, solo si la
 * espera se alarga: animar en cada cuadro retrasa la carga en un teléfono lento. Con animaciones reducidas no late.
 */
export const Skeleton = ({ parts, gap = space.lg }: { parts: readonly SkeletonPart[]; gap?: number }) => {
  const reduce = useReduceMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.set(reduce ? 1 : withDelay(loader.pulseAfter, withRepeat(withTiming(0.55, { duration: loader.pulseMs, easing: Easing.inOut(Easing.quad) }), -1, true)));
  }, [pulse, reduce]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.get() }));
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('Cargando')}>
      <Animated.View entering={FadeIn.duration(motion.base).delay(loader.skeletonAfter)}>
        <Animated.View style={[{ gap }, style]}>
          {parts.map((name, i) => {
            const Part = PARTS[name];
            return <Part key={i} />;
          })}
        </Animated.View>
      </Animated.View>
    </View>
  );
};

const s = StyleSheet.create({
  lines: { flex: 1, gap: space.sm },
  tile: { flex: 1, gap: space.sm },
  compact: { paddingVertical: space.md },
  group: { gap: space.xl },
  bars: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 112 },
  flame: { alignItems: 'center' },
});
