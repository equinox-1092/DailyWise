import { type ReactNode, type Ref, useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, type TextInputInstance, type TextInputProps, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import type { LocalDate } from '@/app/shared/domain/calendar';
import { cleanAmountText, MAX_AMOUNT_CENTS, parseAmountInput } from '@/app/shared/domain/money';
import { t } from '@/app/shared/i18n';
import { errorMessage } from '@/app/shared/presentation/format/error-messages';
import { centsToInput, formatDate, parseDateInput } from '@/app/shared/presentation/format/format';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, layout, motion, radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Chip, Icon, type IconName, IconTile, Press, type Tone, useCardStyle, useTextStyle, Wrap } from './primitives';

/**
 * Campo de texto con etiqueta visible y error debajo (no solo color: icono + texto).
 * Estados: normal, enfocado (anillo de acento), error (fondo rojo suave) y deshabilitado (`editable={false}`).
 * `floating`: más alto y con la etiqueta sobre el borde, para la hoja de acceso.
 * Con `secureTextEntry` muestra el botón para ver u ocultar la contraseña.
 */
export const TextField = ({
  label,
  error,
  hint,
  icon,
  prefix,
  floating,
  hideLabel,
  right,
  ref,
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
  /** Unidad fija delante de lo escrito. El lector de pantalla la omite. */
  prefix?: string;
  floating?: boolean;
  /** Solo para lector de pantalla: el icono y el texto de ejemplo ya dicen qué es. */
  hideLabel?: boolean;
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
    <AppText variant="caption" color={error || focused ? accent : c.textMuted} maxFontSizeMultiplier={floating ? 1.3 : undefined}>
      {label}
    </AppText>
  );
  return (
    <View style={{ gap: space.xs, opacity: editable ? 1 : 0.5 }}>
      {!floating && !hideLabel && labelText}
      <View
        style={[
          s.field,
          floating && s.tall,
          { backgroundColor: floating ? c.sheet : error ? c.badSoft : c.surfaceAlt, borderColor: error ? c.bad : c.borderStrong },
        ]}
      >
        {icon && <Icon name={icon} size={20} color={error ? c.bad : focused ? c.primary : c.textMuted} />}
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
          style={[s.input, text, { lineHeight: undefined, color: error && !floating ? c.onBadSoft : c.text }]}
        />
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? t('Mostrar contraseña') : t('Ocultar contraseña')}
            onPress={() => setHidden((h) => !h)}
            disabled={!editable}
            style={s.eye}
          >
            <Icon name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={c.textMuted} />
          </Pressable>
        )}
        {right && <View style={s.right}>{right}</View>}
        <Animated.View pointerEvents="none" style={[s.ring, { borderColor: accent }, ringStyle]} />
        {/* Tapa un tramo del borde, también el del anillo de foco. */}
        {floating && (
          <View pointerEvents="none" style={[s.floatingLabel, { backgroundColor: c.sheet }]}>
            {labelText}
          </View>
        )}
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

/**
 * Monto en soles con teclado decimal. Devuelve céntimos (o null si está vacío o inválido).
 * Un carácter que no va en un monto (signo, letra, tercer decimal) no entra, y se explica debajo.
 */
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
}) => {
  const [rejected, setRejected] = useState(false);
  const tooHigh = (parseAmountInput(value) ?? 0) > MAX_AMOUNT_CENTS;
  return (
    <TextField
      label={label}
      value={value}
      onChangeText={(v) => {
        const clean = cleanAmountText(v);
        setRejected(clean === null);
        if (clean !== null) onChange(clean, parseAmountInput(clean));
      }}
      keyboardType="decimal-pad"
      prefix="S/"
      placeholder="0.00"
      error={rejected ? t('Solo números y hasta 2 decimales.') : tooHigh ? errorMessage('MONTO_MUY_ALTO') : error}
      hint={hint}
    />
  );
};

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
      onChange={(v, parsed) => {
        setText(v);
        onCents(v.trim() === '' ? null : (parsed ?? -1));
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
      placeholder={t('dd/mm/aaaa')}
      keyboardType="numbers-and-punctuation"
      error={error}
      hint={hint}
      onChangeText={(v) => {
        setText(v);
        onDate(v.trim() === '' ? null : (parseDateInput(v) ?? ''));
      }}
    />
  );
};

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

/** Opción grande con título y ejemplo, para preguntas del perfil. `compact`: en columnas, con el texto debajo. */
export const OptionCard = ({
  title,
  example,
  icon,
  selected,
  onPress,
  compact,
}: {
  title: string;
  example: string;
  icon: string;
  selected: boolean;
  onPress: () => void;
  compact?: boolean;
}) => {
  const c = useTheme();
  const card = useCardStyle(selected ? 'primary' : 'surface');
  const fg = selected ? c.onPrimarySoft : c.text;
  const tile = <IconTile icon={icon} tone="neutral" solid={selected} />;
  const mark = <Icon name={selected ? 'check-circle' : 'circle-outline'} size={20} color={selected ? c.primary : c.borderStrong} />;
  const copy = (
    <View style={compact ? undefined : { flex: 1 }}>
      <AppText variant="heading" color={fg}>
        {title}
      </AppText>
      <AppText variant="caption" color={selected ? c.onPrimarySoft : c.textMuted}>
        {example}
      </AppText>
    </View>
  );
  return (
    <Press
      accessibilityRole="radio"
      accessibilityLabel={`${title}. ${example}`}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[compact ? s.optionCompact : s.option, card, selected && { borderColor: c.primary }]}
    >
      {compact ? (
        <>
          <View style={s.optionTop}>
            {tile}
            {mark}
          </View>
          {copy}
        </>
      ) : (
        <>
          {tile}
          {copy}
          {mark}
        </>
      )}
    </Press>
  );
};

const s = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: TOUCH,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  tall: { minHeight: layout.field, paddingHorizontal: space.lg },
  floatingLabel: { position: 'absolute', top: -10, left: space.md, paddingHorizontal: 6 },
  input: { flex: 1, minHeight: TOUCH, paddingHorizontal: 0, paddingVertical: space.sm },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TOUCH, alignSelf: 'flex-start' },
  box: { width: 22, height: 22, borderRadius: radius.sm - 2, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  boxFill: { position: 'absolute', top: -1.5, left: -1.5, width: 22, height: 22, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', top: -1, left: -1, right: -1, bottom: -1, borderWidth: 2, borderRadius: radius.md },
  eye: { width: TOUCH, height: TOUCH, marginRight: -space.md, alignItems: 'center', justifyContent: 'center' },
  right: { marginRight: -space.md },
  errorRow: { flexDirection: 'row', gap: space.xs, alignItems: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1.5 },
  optionCompact: { flex: 1, gap: space.sm, padding: space.md, borderRadius: radius.lg, borderWidth: 1.5 },
  optionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
});
