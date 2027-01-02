import { type ReactNode, useState } from 'react';
import type { LocalDate } from '@/app/shared/domain/calendar';
import type { Payment } from '@/app/shared/domain/due';
import type { Cents } from '@/app/shared/domain/money';
import { newRequestId } from '@/app/shared/domain/request-id';
import { t } from '@/app/shared/i18n';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, longDate } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { ErrorText } from './feedback';
import { CentsInput, Choice } from './inputs';
import { AppText, IconButton, ListGroup, ListRow, Row } from './primitives';
import { SaveButton } from './save-button';

/** Monto de un pago a una tarjeta o a una deuda, con los montos habituales a un toque. */
export const PaymentForm = ({
  options,
  hint,
  label,
  extra,
  onPay,
  onDone,
}: {
  options: readonly { label: string; cents: Cents }[];
  hint: string;
  label: (amount: string) => string;
  /** Campo propio de la pantalla, bajo el monto. */
  extra?: ReactNode;
  /** `requestId`: repetir el toque no paga dos veces. */
  onPay: (cents: Cents, requestId: string) => Promise<unknown>;
  onDone: () => void;
}) => {
  const [amount, setAmount] = useState<number | null>(options[0].cents);
  const [error, setError] = useState<string | null>(null);
  const [requestId] = useState(newRequestId);
  return (
    <>
      {options.length > 1 && (
        <Choice
          options={options.map((o, i) => ({ value: String(i), label: `${o.label}: ${formatMoney(o.cents)}` }))}
          value={String(options.findIndex((o) => o.cents === amount))}
          onChange={(v) => setAmount(options[Number(v)].cents)}
        />
      )}
      <CentsInput label={t('Monto')} cents={amount} onCents={setAmount} hint={hint} />
      {extra}
      <ErrorText text={error} />
      <SaveButton
        label={label(formatMoney(Math.max(0, amount ?? 0)))}
        savedLabel={t('Registrado')}
        icon="check"
        save={() => {
          setError(null);
          return onPay(amount ?? 0, requestId);
        }}
        onSaved={onDone}
        onError={(e) => setError(describeError(e))}
      />
    </>
  );
};

export const PaymentList = ({ payments, today, onRemove }: { payments: readonly Payment[]; today: LocalDate; onRemove: (p: Payment) => void }) => {
  const c = useTheme();
  if (payments.length === 0) return null;
  return (
    <ListGroup title={t('Pagos hechos')}>
      {payments.map((p) => (
        <ListRow
          key={p.id}
          icon="check-circle-outline"
          title={longDate(p.date, today, 'short')}
          right={
            <Row gap={0}>
              <AppText variant="heading" money>
                {formatMoney(p.amountCents)}
              </AppText>
              <IconButton icon="trash-can-outline" color={c.textMuted} label={t('Eliminar el pago de {amount}', { amount: formatMoney(p.amountCents) })} onPress={() => onRemove(p)} />
            </Row>
          }
        />
      ))}
    </ListGroup>
  );
};
