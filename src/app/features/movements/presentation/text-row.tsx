import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { t } from '@/app/shared/i18n';
import { AppText, IconButton, RowMark, useTextStyle } from '@/app/shared/presentation/components/primitives';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, font, motion, space, spring, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Alto de una línea escrita. */
const LINE = 26;

/**
 * Fila de una tarjeta donde se escribe directo, como el campo relleno de Android: al tocarla el nombre sube y la fila
 * toma fondo y una línea de acento de lado a lado. Un texto largo baja de línea.
 */
export const TextRow = ({ icon, label, value, onChangeText, maxLength, lines, right }: { icon: string; label: string; value: string; onChangeText: (text: string) => void; maxLength: number; /** Admite saltos de línea. */ lines?: boolean; right?: ReactNode }) => {
  const c = useTheme();
  const text = useTextStyle('row');
  const small = useTextStyle('caption');
  const reduce = useReduceMotion();
  const input = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(false);
  const named = focused || value !== '';
  // Un solo nombre que viaja y se achica. Su sitio de arriba está siempre reservado: la fila no cambia de alto.
  const up = useSharedValue(named ? 1 : 0);
  const box = useSharedValue(small.lineHeight + LINE + 2 * space.sm);
  const own = useSharedValue(text.lineHeight);
  useEffect(() => {
    const to = named ? 1 : 0;
    up.set(reduce ? to : withSpring(to, spring.settle));
  }, [named, reduce, up]);
  // Mientras se escribe, la fila es el campo: solo cambia la opacidad de su fondo.
  const on = useSharedValue(0);
  const field = useAnimatedStyle(() => ({ opacity: on.get() }));
  const focus = (next: boolean) => {
    setFocused(next);
    on.set(withTiming(next ? 1 : 0, { duration: motion.fast, easing: easeOut }));
  };
  const clear = !right && !lines && focused && value !== '';
  const end = clear ? <IconButton icon="close-circle" label={t('Borrar {name}', { name: label })} color={c.textMuted} onPress={() => onChangeText('')} /> : right;
  const shrink = 1 - small.fontSize / text.fontSize;
  const accent = focused ? c.primary : c.textMuted;
  const name = useAnimatedStyle(() => ({
    color: interpolateColor(up.get(), [0, 1], [c.text, accent]),
    transform: [{ translateY: (1 - up.get()) * ((box.get() - own.get()) / 2 - space.sm) }, { scale: 1 - up.get() * shrink }],
  }));
  return (
    <Pressable
      accessible={false}
      onPress={() => input.current?.focus()}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingLeft: space.lg, paddingRight: end ? space.xs : space.lg }}
    >
      <Animated.View pointerEvents="none" style={[s.field, { backgroundColor: c.surfaceAlt, borderBottomColor: c.primary }, field]} />
      <RowMark icon={icon} on={named} />
      <View style={{ flex: 1, paddingVertical: space.sm }} onLayout={(e) => box.set(e.nativeEvent.layout.height)}>
        <AppText variant="caption" numberOfLines={1} style={{ opacity: 0 }} accessibilityElementsHidden importantForAccessibility="no">
          {label}
        </AppText>
        <TextInput
          ref={input}
          accessibilityLabel={label}
          value={value}
          // Pegar un texto con saltos no los cuela donde no van.
          onChangeText={(next) => onChangeText(lines ? next : next.replace(/\s*\n\s*/g, ' '))}
          maxLength={maxLength}
          multiline
          submitBehavior={lines ? 'newline' : 'blurAndSubmit'}
          returnKeyType={lines ? undefined : 'done'}
          onFocus={() => focus(true)}
          onBlur={() => focus(false)}
          // El texto marcado se sigue leyendo; el cursor y sus tiradores van en el acento.
          selectionColor={`${c.primary}55`}
          selectionHandleColor={c.primary}
          cursorColor={c.primary}
          style={[text, { lineHeight: undefined, color: c.text, fontFamily: font.medium, padding: 0, minHeight: LINE, textAlignVertical: 'center' }]}
        />
        <Animated.Text
          numberOfLines={1}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no"
          onLayout={(e) => own.set(e.nativeEvent.layout.height)}
          style={[text, { position: 'absolute', left: 0, top: space.sm, transformOrigin: 'left top' }, name]}
        >
          {label}
        </Animated.Text>
      </View>
      {end && <View style={{ marginLeft: -space.sm }}>{end}</View>}
    </Pressable>
  );
};

const s = StyleSheet.create({ field: { ...StyleSheet.absoluteFill, borderBottomWidth: 2 } });
