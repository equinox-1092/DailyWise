import { type ReactNode, type Ref, useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, TextInput, type TextInputInstance, type TextInputProps, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { t } from '@/app/shared/i18n';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, font, layout, motion, radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AmountSheet, type NumberUnit, UNITS } from './amount-sheet';
import { ErrorText } from './feedback';
import { AppText, Chip, Icon, type IconName, Press, type Tone, useTextStyle, Wrap } from './primitives';

/**
 * Campo de texto con etiqueta visible y error debajo (no solo color: icono + texto).
 * Estados: normal, enfocado (anillo de acento), error (borde rojo) y deshabilitado (`editable={false}`).
 * Con `secureTextEntry` muestra el botón para ver u ocultar la contraseña.
 */
export const TextField = ({
  label,
  error,
  hint,
  icon,
  prefix,
  right,
  ref,
  secureTextEntry,
  onReveal,
  editable = true,
  onFocus,
  onBlur,
  ...rest
}: TextInputProps & {
  label: string;
  error?: string;
  hint?: string;
  icon?: IconName;
  /** Unidad fija delante de lo escrito. El lector de pantalla la omite. */
  prefix?: string;
  /** Aviso de cada cambio del ojo. */
  onReveal?: (visible: boolean) => void;
  /** Botón al final del campo. */
  right?: ReactNode;
  ref?: Ref<TextInputInstance>;
}) => {
  const c = useTheme();
  const text = useTextStyle('body');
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
  const labelText = (
    <AppText variant="label" color={error || focused ? accent : c.text}>
      {label}
    </AppText>
  );
  return (
    <View style={{ gap: space.xs + 2, opacity: editable ? 1 : 0.5 }}>
      {labelText}
      <View
        style={[
          s.field,
          { backgroundColor: c.surface, borderColor: error ? c.bad : c.borderStrong },
        ]}
      >
        {icon && <Icon name={icon} size={22} color={error ? c.bad : focused ? c.primary : c.textMuted} />}
        {prefix && (
          <AppText muted accessibilityElementsHidden importantForAccessibility="no">
            {prefix}
          </AppText>
        )}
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
          placeholderTextColor={c.textMuted}
          selectionColor={accent}
          cursorColor={accent}
          style={[s.input, text, { lineHeight: undefined, color: c.text, fontFamily: font.medium }]}
        />
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? t('Mostrar contraseña') : t('Ocultar contraseña')}
            onPress={() => {
              setHidden(!hidden);
              onReveal?.(hidden);
            }}
            disabled={!editable}
            style={s.eye}
          >
            <Icon name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={c.textMuted} />
          </Pressable>
        )}
        {right && <View style={s.right}>{right}</View>}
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

/** Casilla con su texto: toda la fila es el área táctil (48 dp). La palomita entra con un pequeño rebote. */
export const Checkbox = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const p = useSharedValue(checked ? 1 : 0);
  useEffect(() => {
    const to = checked ? 1 : 0;
    p.set(reduce ? withTiming(to, { duration: motion.fast }) : withSpring(to, { duration: 320, dampingRatio: 0.7 }));
  }, [checked, p, reduce]);
  const mark = useAnimatedStyle(() => ({ opacity: Math.min(1, p.get()), transform: [{ scale: 0.5 + 0.5 * p.get() }] }));
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => onChange(!checked)} style={s.check}>
      <View style={[s.box, { borderColor: c.borderStrong }]}>
        <Animated.View style={[s.boxFill, { backgroundColor: c.primary }, mark]}>
          <Icon name="check-bold" size={14} color={c.onPrimary} />
        </Animated.View>
      </View>
      <AppText style={{ flexShrink: 1 }}>{label}</AppText>
    </Pressable>
  );
};

/** Se ve como un campo, pero al tocarlo abre una hoja. */
export const PickerField = ({ label, text, placeholder, icon = 'calendar-blank-outline', error, hint, onPress }: { label: string; text?: string; placeholder: string; icon?: IconName; error?: string; hint?: string; onPress: () => void }) => {
  const c = useTheme();
  return (
    <View style={{ gap: space.xs + 2 }}>
      <AppText variant="label" color={error ? c.bad : c.text}>
        {label}
      </AppText>
      <Press
        accessibilityLabel={`${label}, ${text ?? placeholder}`}
        accessibilityHint={error ?? hint}
        onPress={() => {
          Keyboard.dismiss();
          onPress();
        }}
        style={[s.field, { backgroundColor: c.surface, borderColor: error ? c.bad : c.borderStrong }]}
      >
        <Icon name={icon} size={22} color={error ? c.bad : c.textMuted} />
        <AppText variant="row" color={text ? c.text : c.textMuted} style={{ flex: 1 }}>
          {text ?? placeholder}
        </AppText>
        <Icon name="chevron-down" size={22} color={c.textMuted} />
      </Press>
      {error ? (
        <ErrorText text={error} />
      ) : hint ? (
        <AppText variant="caption" muted>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
};

const FIELD = {
  'S/': { icon: 'cash', empty: 'S/ 0.00' },
  '%': { icon: 'percent-outline', empty: '0 %' },
  n: { icon: 'numeric', empty: '0' },
} as const;

/** Un número con el teclado de la app, igual en todas partes: el del teléfono queda para escribir texto. Vacío entrega null. */
export const NumberField = ({
  label,
  unit,
  value,
  onValue,
  icon = FIELD[unit].icon,
  max,
  error,
  hint,
}: {
  label: string;
  unit: NumberUnit;
  value: number | null | undefined;
  onValue: (value: number | null) => void;
  icon?: IconName;
  max?: number;
  error?: string;
  hint?: string;
}) => {
  const [open, setOpen] = useState(false);
  // Negativo marca un campo por llenar.
  const current = value != null && value >= 0 ? value : null;
  const done = (next: number | null) => {
    setOpen(false);
    onValue(next);
  };
  return (
    <>
      <PickerField label={label} icon={icon} text={current === null ? undefined : UNITS[unit].show(current)} placeholder={FIELD[unit].empty} error={error} hint={hint} onPress={() => setOpen(true)} />
      <AmountSheet visible={open} title={label} unit={unit} value={current} max={max} onPick={done} onEmpty={() => done(null)} onClose={() => setOpen(false)} />
    </>
  );
};

/** Monto en céntimos. */
export const CentsInput = ({ cents, onCents, ...rest }: { label: string; cents: number | null | undefined; onCents: (c: number | null) => void; max?: number; error?: string; hint?: string }) => (
  <NumberField unit="S/" value={cents} onValue={onCents} {...rest} />
);

export function Choice<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string; icon?: string; tone?: Tone }[];
  value: T | null | undefined;
  onChange: (v: T) => void;
}) {
  return (
    <Wrap>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} icon={o.icon} tone={o.tone} selected={value === o.value} onPress={() => onChange(o.value)} />
      ))}
    </Wrap>
  );
}

const s = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: layout.field,
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: space.lg,
  },
  input: { flex: 1, minHeight: TOUCH, paddingHorizontal: 0, paddingVertical: space.sm },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH, alignSelf: 'flex-start' },
  box: { width: 24, height: 24, borderRadius: radius.sm - 2, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  boxFill: { position: 'absolute', top: -1.5, left: -1.5, width: 24, height: 24, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', top: -1, left: -1, right: -1, bottom: -1, borderWidth: 2, borderRadius: radius.control },
  eye: { width: TOUCH, height: TOUCH, marginRight: -space.md, alignItems: 'center', justifyContent: 'center' },
  right: { marginRight: -space.md },
  errorRow: { flexDirection: 'row', gap: space.xs, alignItems: 'center' },
});
