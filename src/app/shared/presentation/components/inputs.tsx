import { type Ref, useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, type TextInputInstance, type TextInputProps, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { LocalDate } from '@/app/shared/domain/calendar';
import { parseAmountInput } from '@/app/shared/domain/money';
import { centsToInput, formatDate, parseDateInput } from '@/app/shared/presentation/format/format';
import { easeOut, motion, radius, space, TOUCH, type, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Chip, Icon, type IconName, Wrap } from './primitives';

/**
 * Campo de texto con etiqueta visible y error debajo (no solo color: icono + texto).
 * Estados: normal, enfocado (anillo de acento), error y deshabilitado (`editable={false}`).
 * Con `secureTextEntry` muestra el botón para ver u ocultar la contraseña.
 * `floating`: la etiqueta vive dentro del campo y sube al enfocarlo o al tener texto;
 * el `placeholder` (un ejemplo) solo se ve con la etiqueta arriba.
 */
export const TextField = ({
  label,
  error,
  hint,
  icon,
  ref,
  floating,
  placeholder,
  secureTextEntry,
  editable = true,
  onFocus,
  onBlur,
  ...rest
}: TextInputProps & {
  label: string;
  error?: string;
  hint?: string;
  icon?: IconName;
  floating?: boolean;
  ref?: Ref<TextInputInstance>;
}) => {
  const c = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  // El anillo de foco es una capa encima del borde: solo se anima su opacidad.
  const ring = useSharedValue(0);
  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.get() }));
  const focus = (on: boolean) => {
    setFocused(on);
    ring.set(withTiming(on ? 1 : 0, { duration: motion.fast, easing: easeOut }));
  };
  const accent = error ? c.bad : c.primary;
  // Etiqueta flotante: sube y se achica con transform (hilo de UI); nunca mueve el layout.
  const up = focused || Boolean(rest.value);
  const lift = useSharedValue(up ? 1 : 0);
  useEffect(() => {
    lift.set(withTiming(up ? 1 : 0, { duration: motion.fast, easing: easeOut }));
  }, [up, lift]);
  const labelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -11 * lift.get() }, { scale: 1 - 0.22 * lift.get() }],
  }));
  return (
    <View style={{ gap: space.xs, opacity: editable ? 1 : 0.5 }}>
      {!floating && (
        <AppText variant="label" color={error || focused ? accent : c.text}>
          {label}
        </AppText>
      )}
      <View
        style={[s.field, floating && s.fieldFloating, { backgroundColor: c.surface, borderColor: error ? c.bad : c.border }]}
      >
        {icon && <Icon name={icon} size={20} color={focused ? c.primary : c.textMuted} />}
        <TextInput
          {...rest}
          ref={ref}
          editable={editable}
          secureTextEntry={secureTextEntry && hidden}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          onFocus={(e) => {
            focus(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            focus(false);
            onBlur?.(e);
          }}
          placeholder={floating && !up ? undefined : placeholder}
          placeholderTextColor={c.textMuted}
          style={[s.input, type.body, floating && s.inputFloating, { color: c.text }]}
        />
        {floating && (
          <View pointerEvents="none" style={[s.floatLabel, { left: icon ? s.field.paddingHorizontal + 28 : s.field.paddingHorizontal }]}>
            <Animated.Text style={[type.body, s.labelOrigin, { color: error || focused ? accent : c.textMuted }, labelStyle]}>
              {label}
            </Animated.Text>
          </View>
        )}
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Mostrar contraseña' : 'Ocultar contraseña'}
            onPress={() => setHidden((h) => !h)}
            disabled={!editable}
            style={s.eye}
          >
            <Icon name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={c.textMuted} />
          </Pressable>
        )}
        <Animated.View pointerEvents="none" style={[s.ring, { borderColor: accent }, ringStyle]} />
      </View>
      {error ? (
        <View style={s.errorRow} accessibilityLiveRegion="polite">
          <Icon name="alert-circle-outline" size={16} color={c.bad} />
          <AppText variant="caption" color={c.bad} style={{ flex: 1 }}>
            {error}
          </AppText>
        </View>
      ) : hint ? (
        <AppText variant="caption" muted>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
};

/** Casilla con su texto: toda la fila es el área táctil (48 dp). */
export const Checkbox = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      style={({ pressed }) => [s.check, pressed && { opacity: 0.7 }]}
    >
      <Icon name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'} color={checked ? c.primary : c.textMuted} />
      <AppText>{label}</AppText>
    </Pressable>
  );
};

/** Monto en soles con teclado decimal. Devuelve céntimos (o null si está vacío o inválido). */
export const MoneyField = ({
  label,
  value,
  onChange,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (text: string, cents: number | null) => void;
  error?: string;
  hint?: string;
}) => (
  <TextField
    label={label}
    value={value}
    onChangeText={(t) => onChange(t, parseAmountInput(t))}
    keyboardType="decimal-pad"
    placeholder="S/ 0.00"
    error={error}
    hint={hint}
  />
);

/** Monto con su texto local (permite escribir "12." sin perderlo). */
export const CentsInput = ({
  label,
  cents,
  onCents,
  error,
  hint,
}: {
  label: string;
  cents: number | null | undefined;
  onCents: (c: number | null) => void;
  error?: string;
  hint?: string;
}) => {
  const [text, setText] = useState(centsToInput(cents));
  return (
    <MoneyField
      label={label}
      value={text}
      error={error}
      hint={hint}
      onChange={(t, c) => {
        setText(t);
        onCents(t.trim() === '' ? null : (c ?? -1));
      }}
    />
  );
};

/** Fecha dd/mm/aaaa. Entrega null si está vacía y '' si es inválida (para que falle la validación). */
export const DateInput = ({
  label,
  value,
  onDate,
  error,
  hint,
}: {
  label: string;
  value: LocalDate | null | undefined;
  onDate: (d: LocalDate | null) => void;
  error?: string;
  hint?: string;
}) => {
  const [text, setText] = useState(value ? formatDate(value) : '');
  return (
    <TextField
      label={label}
      value={text}
      placeholder="dd/mm/aaaa"
      keyboardType="numbers-and-punctuation"
      error={error}
      hint={hint}
      onChangeText={(t) => {
        setText(t);
        onDate(t.trim() === '' ? null : (parseDateInput(t) ?? ''));
      }}
    />
  );
};

export function Choice<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string; icon?: string }[];
  value: T | null | undefined;
  onChange: (v: T) => void;
}) {
  return (
    <Wrap>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} icon={o.icon} selected={value === o.value} onPress={() => onChange(o.value)} />
      ))}
    </Wrap>
  );
}

/** Opción grande con título y ejemplo, para preguntas del perfil. */
export const OptionCard = ({
  title,
  example,
  icon,
  selected,
  onPress,
}: {
  title: string;
  example: string;
  icon: string;
  selected: boolean;
  onPress: () => void;
}) => {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        s.option,
        { backgroundColor: selected ? c.primarySoft : c.surface, borderColor: selected ? c.primary : c.borderStrong },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      <Icon name={icon} size={28} color={selected ? c.primary : c.textMuted} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="heading">{title}</AppText>
        <AppText variant="caption" muted>
          {example}
        </AppText>
      </View>
      <Icon name={selected ? 'radiobox-marked' : 'radiobox-blank'} color={selected ? c.primary : c.textMuted} />
    </Pressable>
  );
};

const s = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: TOUCH + 4,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, minHeight: TOUCH + 4, paddingHorizontal: 0 },
  fieldFloating: { minHeight: 56 },
  inputFloating: { minHeight: 56, paddingTop: 20, paddingBottom: 4 },
  floatLabel: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' },
  labelOrigin: { transformOrigin: 'left center' },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TOUCH, alignSelf: 'flex-start' },
  ring: { position: 'absolute', top: -1, left: -1, right: -1, bottom: -1, borderWidth: 2, borderRadius: radius.md },
  eye: { width: TOUCH, height: TOUCH, marginRight: -space.md, alignItems: 'center', justifyContent: 'center' },
  errorRow: { flexDirection: 'row', gap: space.xs, alignItems: 'center' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    minHeight: TOUCH + 24,
  },
});
