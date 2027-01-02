import { type ReactNode, useState } from 'react';
import { MAX_AMOUNT_CENTS, parseAmountInput, parsePercentInput } from '@/app/shared/domain/money';
import { t } from '@/app/shared/i18n';
import { centsToInput, formatMoney, formatPercent, together, typedMoney } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { AmountKeypad, applyKey } from './amount-keypad';
import { BigAmount } from './day-ring';
import { ErrorText, Sheet } from './feedback';
import { AppText, Button } from './primitives';

/** Qué se escribe: soles (en céntimos), un porcentaje (en puntos básicos) o una cantidad entera. */
export type NumberUnit = 'S/' | '%' | 'n';
export const UNITS = {
  'S/': { parse: parseAmountInput, input: centsToInput, show: formatMoney, max: MAX_AMOUNT_CENTS },
  '%': { parse: parsePercentInput, input: (bp: number | null) => (bp === null ? '' : String(bp / 100)), show: formatPercent, max: 10_000 },
  n: { parse: (text: string) => (/^\d+$/.test(text) ? Number(text) : null), input: (n: number | null) => (n === null ? '' : String(n)), show: String, max: 999 },
} as const;

type Props = {
  value: number | null;
  unit?: NumberUnit;
  max?: number;
  onPick: (value: number) => void;
  /** Si se puede dejar vacío, qué hacer. Sin esto, hay que escribir más que 0. */
  onEmpty?: () => void;
  /** Campo propio de la pantalla, sobre el botón. */
  extra?: ReactNode;
};

/** Se monta al abrir la hoja: siempre empieza con el número actual. */
const Body = ({ value, unit = 'S/', max, onPick, onEmpty, extra }: Props) => {
  const c = useTheme();
  const { parse, input, show, max: top } = UNITS[unit];
  const [text, setText] = useState(input(value));
  // La primera tecla reemplaza el número que había; borrar lo corrige desde el final.
  const [fresh, setFresh] = useState(true);
  const next = parse(text);
  const limit = max ?? top;
  // Un porcentaje mayor que 100 no se puede leer: también es pasarse.
  const over = text !== '' && (next === null || next > limit);
  const color = text ? c.text : c.textMuted;
  return (
    <>
      {unit === 'S/' ? (
        <BigAmount text={typedMoney(text)} color={color} live />
      ) : (
        <AppText variant="display" money color={color} accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
          {`${text || '0'}${unit === '%' ? ' %' : ''}`}
        </AppText>
      )}
      <ErrorText text={over ? together(t('El máximo es {amount}', { amount: show(limit) })) : null} />
      <AmountKeypad
        integer={unit === 'n'}
        onKey={(key) => {
          setText((x) => applyKey(fresh && /[\d.]/.test(key) ? '' : x, key));
          setFresh(false);
        }}
      />
      {extra}
      <Button
        label={unit === 'S/' ? t('Usar este monto') : t('Usar este número')}
        icon="check"
        disabled={over || (!onEmpty && !next)}
        onPress={() => (next === null ? onEmpty?.() : onPick(next))}
      />
    </>
  );
};

/** Escribir o corregir un número con el teclado de la app. */
export const AmountSheet = ({ visible, title, onClose, ...body }: Props & { visible: boolean; title?: string; onClose: () => void }) => (
  <Sheet visible={visible} onClose={onClose} title={title ?? t('¿Cuánto fue?')}>
    <Body {...body} />
  </Sheet>
);
