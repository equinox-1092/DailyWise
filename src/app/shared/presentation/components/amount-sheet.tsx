import { useState } from 'react';
import { parseAmountInput } from '@/app/shared/domain/money';
import { t } from '@/app/shared/i18n';
import { centsToInput, typedMoney } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { AmountKeypad, applyKey } from './amount-keypad';
import { BigAmount } from './day-ring';
import { Sheet } from './feedback';
import { Button } from './primitives';

/** Se monta al abrir la hoja: siempre empieza con el monto actual. */
const Body = ({ cents, onPick }: { cents: number; onPick: (cents: number) => void }) => {
  const c = useTheme();
  const [text, setText] = useState(centsToInput(cents || null));
  // La primera tecla reemplaza el monto que había; borrar lo corrige desde el final.
  const [fresh, setFresh] = useState(true);
  const next = parseAmountInput(text) ?? 0;
  return (
    <>
      <BigAmount text={typedMoney(text)} color={text ? c.text : c.textMuted} live />
      <AmountKeypad
        onKey={(key) => {
          setText((x) => applyKey(fresh && /[\d.]/.test(key) ? '' : x, key));
          setFresh(false);
        }}
      />
      <Button label={t('Usar este monto')} icon="check" disabled={next <= 0} onPress={() => onPick(next)} />
    </>
  );
};

/** Corregir un monto ya escrito, con el mismo teclado que al registrar. */
export const AmountSheet = ({ visible, title, cents, onPick, onClose }: { visible: boolean; title?: string; cents: number; onPick: (cents: number) => void; onClose: () => void }) => (
  <Sheet visible={visible} onClose={onClose} title={title ?? t('¿Cuánto fue?')}>
    <Body cents={cents} onPick={onPick} />
  </Sheet>
);
