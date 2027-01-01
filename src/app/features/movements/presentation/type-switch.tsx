import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import type { MovementType } from '@/app/features/movements/domain/movement';
import { msg, t } from '@/app/shared/i18n';
import { AppText } from '@/app/shared/presentation/components/primitives';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { radius, space, spring, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';

const TYPES: { value: MovementType; label: string }[] = [
  { value: 'GASTO', label: msg('Gasto') },
  { value: 'INGRESO', label: msg('Ingreso') },
];
const LINE = 32;

/** Gasto o ingreso, como las pestañas de Android: los dos nombres y una línea que se desliza bajo el elegido. */
export const TypeSwitch = ({ value, onChange }: { value: MovementType; onChange: (type: MovementType) => void }) => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const [tab, setTab] = useState(0);
  const index = TYPES.findIndex((x) => x.value === value);
  const at = useSharedValue(index);
  useEffect(() => {
    at.set(reduce ? index : withSpring(index, spring.settle));
  }, [at, index, reduce]);
  const line = useAnimatedStyle(() => ({ transform: [{ translateX: at.get() * tab + (tab - LINE) / 2 }] }));
  return (
    <View accessibilityRole="tablist" style={s.tabs} onLayout={(e) => setTab(e.nativeEvent.layout.width / TYPES.length)}>
      {TYPES.map((x) => (
        <Pressable
          key={x.value}
          accessibilityRole="tab"
          accessibilityState={{ selected: x.value === value }}
          onPress={() => {
            if (x.value === value) return;
            onChange(x.value);
            void Haptics.selectionAsync().catch(() => undefined);
          }}
          style={({ pressed }) => [s.tab, pressed && { opacity: 0.6 }]}
        >
          <AppText variant="heading" color={x.value === value ? c.text : c.textMuted}>
            {t(x.label)}
          </AppText>
        </Pressable>
      ))}
      {tab > 0 && <Animated.View pointerEvents="none" style={[s.line, { backgroundColor: c.primary }, line]} />}
    </View>
  );
};

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', width: '100%', maxWidth: 216, alignSelf: 'center' },
  tab: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs },
  line: { position: 'absolute', left: 0, bottom: 4, width: LINE, height: 3, borderRadius: radius.pill },
});
