import { useState } from 'react';
import { parseAmountInput } from '@/app/shared/domain/money';
import { t } from '@/app/shared/i18n';
import { centsToInput, formatMoney, together, typedMoney } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { AmountKeypad, applyKey } from './amount-keypad';
import { BigAmount } from './day-ring';
import { ErrorText, Sheet } from './feedback';
import { Button } from './primitives';

/** Se monta al abrir la hoja: siempre empieza con el monto actual. */
const Body = ({ cents, max, optional, onPick }: { cents: number; max?: number; optional?: boolean; onPick: (cents: number) => void }) => {
  const c = useTheme();
  const [text, setText] = useState(centsToInput(cents || null));
  // La primera tecla reemplaza el monto que había; borrar lo corrige desde el final.
  const [fresh, setFresh] = useState(true);
  const next = parseAmountInput(text) ?? 0;
  const over = max !== undefined && next > max;
  return (
    <>
      <BigAmount text={typedMoney(text)} color={text ? c.text : c.textMuted} live />
      <ErrorText text={over ? together(t('El máximo es {amount}', { amount: formatMoney(max) })) : null} />
      <AmountKeypad
        onKey={(key) => {
          setText((x) => applyKey(fresh && /[\d.]/.test(key) ? '' : x, key));
          setFresh(false);
        }}
      />
      <Button label={t('Usar este monto')} icon="check" disabled={over || (next <= 0 && !optional)} onPress={() => onPick(next)} />
    </>
  );
};

/** Corregir un monto ya escrito, con el mismo teclado que al registrar. */
export const AmountSheet = ({
  visible,
  title,
  cents,
  max,
  optional,
  onPick,
  onClose,
}: {
  visible: boolean;
  title?: string;
  cents: number;
  max?: number;
  /** Se puede dejar vacío: entrega 0. */
  optional?: boolean;
  onPick: (cents: number) => void;
  onClose: () => void;
}) => (
  <Sheet visible={visible} onClose={onClose} title={title ?? t('¿Cuánto fue?')}>
    <Body cents={cents} max={max} optional={optional} onPick={onPick} />
  </Sheet>
);
