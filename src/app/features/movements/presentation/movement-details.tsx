import { addDays } from '@/app/shared/domain/calendar';
import { INSTALLMENTS_MAX, installmentCents } from '@/app/features/cards/domain/credit-card';
import type { Necessity, PaymentMethod } from '@/app/features/movements/domain/movement';
import { t } from '@/app/shared/i18n';
import { DateInput, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Chip, type Tone, Wrap } from '@/app/shared/presentation/components/primitives';
import { formatDate, formatMoney } from '@/app/shared/presentation/format/format';
import { NECESSITY_LABEL } from './labels';
import { MethodPicker } from './method-picker';
import { ReceiptField } from './receipt-field';

const NECESSITY_LOOK: Record<Necessity, { icon: string; tone: Tone }> = {
  NECESARIO: { icon: 'check-decagram-outline', tone: 'good' },
  OPCIONAL: { icon: 'help-rhombus-outline', tone: 'warn' },
  INNECESARIO: { icon: 'close-octagon-outline', tone: 'bad' },
};
export const necessityOptions = () =>
  (Object.keys(NECESSITY_LOOK) as Necessity[]).map((value) => ({ value, label: t(NECESSITY_LABEL[value]), ...NECESSITY_LOOK[value] }));

export interface Details {
  date: string;
  paymentMethod: PaymentMethod;
  description: string;
  notes: string;
  cardId?: number | null;
  installments?: number;
  receipt?: string | null;
}

/** Campos secundarios: tienen valores por defecto, así que no suman toques al registro rápido. */
export const MovementDetails = ({
  value,
  onChange,
  today,
  dateError,
  amountCents,
  isExpense,
}: {
  value: Details;
  onChange: (patch: Partial<Details>) => void;
  today: string;
  dateError?: string;
  /** Para decir cuánto sale cada cuota. */
  amountCents: number;
  isExpense: boolean;
}) => {
  const yesterday = addDays(today, -1);
  const installments = value.installments ?? 1;
  const isOther = value.date !== today && value.date !== yesterday;
  return (
    <>
      <TextField label={t('Descripción (opcional)')} value={value.description} onChangeText={(description) => onChange({ description })} maxLength={80} />
      <MethodPicker method={value.paymentMethod} cardId={value.cardId ?? null} isExpense={isExpense} onChange={(paymentMethod, cardId) => onChange({ paymentMethod, cardId })} />
      {isExpense && value.paymentMethod === 'CREDITO' && value.cardId != null && (
        <TextField
          label={t('Cuotas')}
          keyboardType="number-pad"
          maxLength={2}
          value={installments > 0 ? String(installments) : ''}
          onChangeText={(text) => onChange({ installments: Number(text.replace(/\D/g, '')) })}
          hint={
            installments > 1 && installments <= INSTALLMENTS_MAX && amountCents >= installments
              ? t('{n} pagos de unos {amount}. Hoy cuenta solo el primero.', { n: installments, amount: formatMoney(installmentCents(amountCents, installments, 1)) })
              : t('1 = lo pagas completo en el próximo corte.')
          }
        />
      )}
      <AppText variant="label">{t('Fecha')}</AppText>
      <Wrap>
        <Chip label={t('Hoy')} selected={value.date === today} onPress={() => onChange({ date: today })} />
        <Chip label={t('Ayer')} selected={value.date === yesterday} onPress={() => onChange({ date: yesterday })} />
        <Chip label={isOther && value.date ? formatDate(value.date) : t('Otra fecha')} selected={isOther} onPress={() => onChange({ date: '' })} />
      </Wrap>
      {isOther && <DateInput label={t('Fecha (dd/mm/aaaa)')} value={value.date || null} onDate={(d) => onChange({ date: d ?? '' })} error={dateError} />}
      <TextField label={t('Notas (opcional)')} value={value.notes} onChangeText={(notes) => onChange({ notes })} multiline maxLength={500} />
      {isExpense && <ReceiptField name={value.receipt ?? null} onChange={(receipt) => onChange({ receipt })} />}
    </>
  );
};
