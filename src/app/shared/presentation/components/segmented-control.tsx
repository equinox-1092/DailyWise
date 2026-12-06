import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { easeOut, motion, radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText } from './primitives';

/**
 * Interruptor de opciones excluyentes. El activo se distingue por el fondo de acento y el peso
 * del texto, no solo por el texto. El indicador se desliza con transform (hilo de UI).
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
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
      {segment > 0 && <Animated.View style={[s.pill, { width: segment, backgroundColor: c.primary }, pill]} />}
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
            <AppText variant="label" color={active ? c.onPrimary : c.text} style={active && s.bold}>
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
  track: { flexDirection: 'row', padding: PAD, borderRadius: radius.md + PAD },
  pill: { position: 'absolute', top: PAD, bottom: PAD, left: PAD, borderRadius: radius.md },
  segment: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  bold: { fontWeight: '700' },
});
