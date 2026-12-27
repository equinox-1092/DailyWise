import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { radius, space, spring, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Press } from './primitives';

/**
 * Interruptor de opciones excluyentes. El activo se distingue por la pastilla y el color del texto.
 * El indicador se desliza con transform (hilo de UI).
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
  // En oscuro no hay sombra que la levante: se tiñe.
  const flat = c.cardShadow === 'none';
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
    x.set(withSpring(index * segment, spring.settle));
  }, [index, segment, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <View
      accessibilityRole="tablist"
      style={[s.track, { backgroundColor: c.surfaceAlt }]}
      onLayout={(e) => setSegment((e.nativeEvent.layout.width - PAD * 2) / options.length)}
    >
      {segment > 0 && <Animated.View style={[s.pill, { width: segment, backgroundColor: flat ? c.primarySoft : c.surface, boxShadow: c.cardShadow }, pill]} />}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Press
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={s.segment}
          >
            <AppText variant="label" color={!active ? c.textMuted : flat ? c.onPrimarySoft : c.text}>
              {o.label}
            </AppText>
          </Press>
        );
      })}
    </View>
  );
}

const PAD = 4;
const s = StyleSheet.create({
  track: { flexDirection: 'row', padding: PAD, borderRadius: radius.control },
  pill: { position: 'absolute', top: PAD, bottom: PAD, left: PAD, borderRadius: radius.control - PAD },
  segment: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
});
