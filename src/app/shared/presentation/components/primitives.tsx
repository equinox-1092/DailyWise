import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, type PressableProps, ScrollView, StyleSheet, Text, type TextProps, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { brand, easeOut, motion, radius, space, TOUCH, type, useTheme } from '@/app/shared/presentation/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const Icon = ({ name, size = 22, color }: { name: IconName | string; size?: number; color?: string }) => {
  const c = useTheme();
  return <MaterialCommunityIcons name={name as IconName} size={size} color={color ?? c.text} />;
};

type Variant = keyof typeof type;

export const AppText = ({
  variant = 'body',
  muted,
  color,
  money,
  style,
  ...rest
}: TextProps & { variant?: Variant; muted?: boolean; color?: string; money?: boolean }) => {
  const c = useTheme();
  return (
    <Text
      {...rest}
      style={[
        type[variant],
        { color: color ?? (muted ? c.textMuted : c.text) },
        money && styles.tabular,
        style,
      ]}
    />
  );
};

export const Screen = ({
  children,
  scroll = true,
  padded = true,
  edges = ['top'],
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
}) => {
  const c = useTheme();
  const inner: ViewStyle = padded ? { padding: space.lg, gap: space.lg } : {};
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={[inner, { paddingBottom: space.xxl * 3 }]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
    </SafeAreaView>
  );
};

export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => {
  const c = useTheme();
  return <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }, style]}>{children}</View>;
};

type ButtonKind = 'primary' | 'brand' | 'secondary' | 'ghost' | 'danger';

export const Button = ({
  label,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) => {
  const c = useTheme();
  // Secundario: relleno del acento; ghost: contorno del acento. Ambos se leen como botón sobre una tarjeta blanca.
  const bg = { primary: c.primary, brand: brand.teal, secondary: c.primarySoft, ghost: 'transparent', danger: c.badSoft }[kind];
  const fg = { primary: c.onPrimary, brand: brand.paper, secondary: c.primary, ghost: c.primary, danger: c.bad }[kind];
  const edge = { primary: c.primary, brand: 'transparent', secondary: `${c.primary}59`, ghost: c.primary, danger: c.bad }[kind];
  const off = disabled || loading;
  // Escala en el hilo de UI: responde al tocar (no al soltar) y se puede interrumpir.
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const to = (v: number, duration: number) => scale.set(withTiming(v, { duration, easing: easeOut }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy: loading }}
      onPress={onPress}
      onPressIn={() => to(motion.pressScale, motion.press)}
      onPressOut={() => to(1, motion.release)}
      disabled={off}
      style={[
        styles.button,
        { backgroundColor: bg, borderColor: edge, opacity: disabled ? 0.5 : 1 },
        // 'brand': el degradado de marca, solo en la acción principal de acceso.
        kind === 'brand' && { backgroundImage: brand.gradient },
        pressStyle,
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon && <Icon name={icon} size={20} color={fg} />}
      <AppText variant="heading" color={fg}>
        {loading ? 'Un momento…' : label}
      </AppText>
    </AnimatedPressable>
  );
};

export const IconButton = ({
  icon,
  label,
  onPress,
  color,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={onPress}
    hitSlop={4}
    style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
  >
    <Icon name={icon} color={color} />
  </Pressable>
);

export const Chip = ({
  label,
  selected,
  onPress,
  icon,
  ...rest
}: { label: string; selected: boolean; onPress: () => void; icon?: string } & Omit<PressableProps, 'style'>) => {
  const c = useTheme();
  return (
    <Pressable
      {...rest}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? c.primarySoft : c.surface,
          borderColor: selected ? c.primary : c.borderStrong,
        },
        pressed && styles.pressed,
      ]}
    >
      {icon && <Icon name={icon} size={18} color={selected ? c.primary : c.textMuted} />}
      <AppText variant="label" color={selected ? c.primary : c.text}>
        {label}
      </AppText>
    </Pressable>
  );
};

export const Row = ({ children, gap = space.sm, style }: { children: ReactNode; gap?: number; style?: ViewStyle }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
);

export const Wrap = ({ children }: { children: ReactNode }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{children}</View>
);

export const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.md },
  button: {
    minHeight: TOUCH + 4,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  // Respuesta inmediata al presionar (no al soltar): escala 0.96.
  pressed: { transform: [{ scale: 0.96 }], opacity: 0.85 },
  iconButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  chip: {
    minHeight: TOUCH,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
  },
});
