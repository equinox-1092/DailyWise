import { useState } from 'react';
import { View } from 'react-native';
import type { Payment } from '@/app/shared/domain/due';
import type { Cents } from '@/app/shared/domain/money';
import { t } from '@/app/shared/i18n';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatDate, formatMoney } from '@/app/shared/presentation/format/format';
import { ErrorText } from './feedback';
import { CentsInput, Choice } from './inputs';
import { AppText, IconButton, ListRow } from './primitives';
import { SaveButton } from './save-button';

/** Monto de un pago a una tarjeta o a una deuda, con los montos habituales a un toque. */
export const PaymentForm = ({
  options,
  hint,
  label,
  onPay,
  onDone,
}: {
  options: readonly { label: string; cents: Cents }[];
  hint: string;
  label: (amount: string) => string;
  onPay: (cents: Cents) => Promise<unknown>;
  onDone: () => void;
}) => {
  // Sube al tocar un monto habitual, para que el campo se vuelva a llenar. Al escribir no cambia: perdería el foco.
  const [fills, setFills] = useState(0);
  const [amount, setAmount] = useState<number | null>(options[0].cents);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {options.length > 1 && (
        <Choice
          options={options.map((o, i) => ({ value: String(i), label: `${o.label}: ${formatMoney(o.cents)}` }))}
          value={String(options.findIndex((o) => o.cents === amount))}
          onChange={(v) => {
            setFills(fills + 1);
            setAmount(options[Number(v)].cents);
          }}
        />
      )}
      <CentsInput key={fills} label={t('Monto')} cents={amount} onCents={setAmount} hint={hint} />
      <ErrorText text={error} />
      <SaveButton
        label={label(formatMoney(Math.max(0, amount ?? 0)))}
        savedLabel={t('Registrado')}
        icon="check"
        save={() => {
          setError(null);
          return onPay(amount ?? 0);
        }}
        onSaved={onDone}
        onError={(e) => setError(describeError(e))}
      />
    </>
  );
};

export const PaymentList = ({ payments, onRemove }: { payments: readonly Payment[]; onRemove: (p: Payment) => void }) =>
  payments.length > 0 && (
    <View>
      <AppText variant="label">{t('Pagos registrados')}</AppText>
      {payments.map((p) => (
        <ListRow
          key={p.id}
          icon="check-circle-outline"
          title={formatMoney(p.amountCents)}
          detail={formatDate(p.date)}
          right={<IconButton icon="trash-can-outline" label={t('Eliminar el pago de {amount}', { amount: formatMoney(p.amountCents) })} onPress={() => onRemove(p)} />}
        />
      ))}
    </View>
  );
