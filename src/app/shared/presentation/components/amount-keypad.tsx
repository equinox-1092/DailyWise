import { memo, useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { t } from '@/app/shared/i18n';
import { radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { typedMoney } from '@/app/shared/presentation/format/format';
import { BigAmount } from './day-ring';
import { AppText, Icon, Press } from './primitives';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'] as const;

/** Aplica una tecla al texto del monto: máximo 7 enteros y 2 decimales. */
export const applyKey = (current: string, key: string): string => {
  if (key === 'CLEAR') return '';
  if (key === '⌫') return current.slice(0, -1);
  if (key === '.') return current.includes('.') ? current : `${current || '0'}.`;
  const [int, dec] = current.split('.');
  if (dec !== undefined) return dec.length >= 2 ? current : current + key;
  if (int === '0') return key;
  return int.length >= 7 ? current : current + key;
};

/** Teclado numérico propio: aparece al instante (sin esperar el teclado del sistema). */
export const AmountKeypad = memo(({ onKey, integer }: { onKey: (key: string) => void; /** Sin punto decimal. */ integer?: boolean }) => {
  const c = useTheme();
  // Teclas más bajas en pantallas de poca altura.
  const compact = useWindowDimensions().height < 700;
  return (
    <View style={s.grid}>
      {KEYS.map((key) => integer && key === '.' ? <View key={key} style={s.key} /> : (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLabel={key === '⌫' ? t('Borrar') : key === '.' ? t('Punto decimal') : key}
          onPress={() => onKey(key)}
          onLongPress={key === '⌫' ? () => onKey('CLEAR') : undefined}
          style={({ pressed }) => [s.key, compact && { height: TOUCH }, { backgroundColor: pressed ? c.border : c.surfaceAlt }]}
        >
          {key === '⌫' ? <Icon name="backspace-outline" /> : <AppText variant="title" style={s.digit}>{key}</AppText>}
        </Pressable>
      ))}
    </View>
  );
});
AmountKeypad.displayName = 'AmountKeypad';

/** El teclado de la app en una pantalla: se puede guardar, y se guarda solo cuando aparece el del teléfono (para escribir texto). */
export const useKeypad = () => {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => setOpen(false));
    return () => sub.remove();
  }, []);
  const set = (next: boolean) => {
    if (next) Keyboard.dismiss();
    setOpen(next);
  };
  return { open, set };
};

type Keypad = ReturnType<typeof useKeypad>;

/** El teclado con el botón que lo guarda para ver lo que tapa, y lo devuelve. */
export const KeypadPanel = ({ keypad, onKey }: { keypad: Keypad; onKey: (key: string) => void }) => {
  const c = useTheme();
  return (
    <>
      <Press accessibilityState={{ expanded: keypad.open }} onPress={() => keypad.set(!keypad.open)} hitSlop={{ top: space.sm, bottom: space.xs }} style={s.toggle}>
        <Icon name={keypad.open ? 'chevron-down' : 'chevron-up'} size={22} color={c.textMuted} />
        <AppText variant="label" muted>
          {keypad.open ? t('Ocultar teclado') : t('Mostrar teclado')}
        </AppText>
      </Press>
      {keypad.open && <AmountKeypad onKey={onKey} />}
    </>
  );
};

/** El monto que se está escribiendo. Tocarlo devuelve el teclado. */
export const TypedAmount = ({ typed, size, width, keypad }: { typed: string; size?: number; width?: number; keypad: Keypad }) => {
  const c = useTheme();
  const text = typedMoney(typed);
  return (
    <Press accessibilityLabel={t('Cambiar el monto, {amount}', { amount: text })} onPress={() => keypad.set(true)} style={s.typed}>
      <BigAmount text={text} size={size} width={width} color={typed ? c.text : c.textMuted} live />
    </Press>
  );
};

const s = StyleSheet.create({
  toggle: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs },
  typed: { minHeight: 72, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  digit: { fontSize: 22, lineHeight: 28 },
  // Base menor que un tercio y crece: con los espacios siguen cabiendo tres por fila en 320 dp.
  key: { flexBasis: '30%', flexGrow: 1, height: 56, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
});
