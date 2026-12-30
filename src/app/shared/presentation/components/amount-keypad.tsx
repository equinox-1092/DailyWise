import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { t } from '@/app/shared/i18n';
import { radius, space, TOUCH, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Icon } from './primitives';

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
export const AmountKeypad = memo(({ onKey, compact }: { onKey: (key: string) => void; /** Teclas más bajas, para pantallas de poca altura. */ compact?: boolean }) => {
  const c = useTheme();
  return (
    <View style={s.grid}>
      {KEYS.map((key) => (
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

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  digit: { fontSize: 22, lineHeight: 28 },
  // Base menor que un tercio y crece: con los espacios siguen cabiendo tres por fila en 320 dp.
  key: { flexBasis: '30%', flexGrow: 1, height: 56, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
});
