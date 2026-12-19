import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { easeOut, motion, radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText } from './primitives';

/**
 * Interruptor de opciones excluyentes. El activo se distingue por la pastilla y el color del texto.
 * El indicador se desliza con transform (hilo de UI). `solid`: pastilla con el acento, para ajustes.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  solid,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  solid?: boolean;
}) {
  const c = useTheme();
  const [segment, setSegment] = useState(0);
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const x = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (segment === 0) return;
    // La primera vez el indicador se coloca sin deslizarse (p. ej. al abrir directo en el segundo).
    if (!placed.current) {
      placed.current = true;
      x.set(index * segment);
      return;
    }
    x.set(withTiming(index * segment, { duration: motion.base, easing: easeOut }));
  }, [index, segment, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <View
      accessibilityRole="tablist"
      style={[s.track, { backgroundColor: c.surfaceAlt }]}
      onLayout={(e) => setSegment((e.nativeEvent.layout.width - PAD * 2) / options.length)}
    >
      {segment > 0 && <Animated.View style={[s.pill, { width: segment, backgroundColor: solid ? c.primary : c.surface, boxShadow: solid ? 'none' : c.cardShadow }, pill]} />}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={s.segment}
          >
            <AppText variant="label" color={!active ? c.textMuted : solid ? c.onPrimary : c.text}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const PAD = 4;
const s = StyleSheet.create({
  track: { flexDirection: 'row', padding: PAD, borderRadius: radius.pill },
  pill: { position: 'absolute', top: PAD, bottom: PAD, left: PAD, borderRadius: radius.pill },
  segment: { flex: 1, minHeight: TOUCH - PAD, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
});
