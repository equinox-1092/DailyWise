import { useState } from 'react';
import { View } from 'react-native';
import { addDays, isValidLocalDate } from '@/app/shared/domain/calendar';
import { pastDates } from '@/app/shared/domain/date-wheel';
import { INSTALLMENTS_MAX, installmentCents } from '@/app/features/cards/domain/credit-card';
import type { Necessity, PaymentMethod } from '@/app/features/movements/domain/movement';
import { t } from '@/app/shared/i18n';
import { Choice, TextField } from '@/app/shared/presentation/components/inputs';
import { DateSheet } from '@/app/shared/presentation/components/date-wheel';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { AppText, Chip, ListRow, type Tone, Wrap } from '@/app/shared/presentation/components/primitives';
import { formatMoney, longDate } from '@/app/shared/presentation/format/format';
import { space } from '@/app/shared/presentation/theme/tokens';
import { NECESSITY_LABEL } from './labels';
import { MethodPicker } from './method-picker';
import { ReceiptField } from './receipt-field';

const NECESSITY_LOOK: Record<Necessity, { icon: string; tone: Tone }> = {
  NECESARIO: { icon: 'check-decagram-outline', tone: 'good' },
  OPCIONAL: { icon: 'help-rhombus-outline', tone: 'warn' },
  INNECESARIO: { icon: 'close-octagon-outline', tone: 'bad' },
};
const necessityOptions = () => (Object.keys(NECESSITY_LOOK) as Necessity[]).map((value) => ({ value, label: t(NECESSITY_LABEL[value]), ...NECESSITY_LOOK[value] }));

/** Una fila con lo elegido; "Cambiar" muestra las tres. Sin nada elegido, pregunta. `boxed`: dentro de una tarjeta. */
export const NecessityRow = ({ value, onChange, boxed }: { value: Necessity | null; onChange: (value: Necessity) => void; boxed?: boolean }) => {
  const [open, setOpen] = useState(false);
  if (value !== null && !open) {
    return (
      <ListRow
        flush={!boxed}
        icon={NECESSITY_LOOK[value].icon}
        tone={value === 'NECESARIO' ? undefined : NECESSITY_LOOK[value].tone}
        title={t(NECESSITY_LABEL[value])}
        value={t('Cambiar')}
        arrow={false}
        label={`${t('¿Era necesario?')} ${t(NECESSITY_LABEL[value])}. ${t('Cambiar')}`}
        onPress={() => setOpen(true)}
      />
    );
  }
  return (
    <View style={[{ gap: space.sm }, boxed && { padding: space.lg }]}>
      <AppText variant="label">{t('¿Era necesario?')}</AppText>
      <Choice
        options={necessityOptions()}
        value={value}
        onChange={(v) => {
          onChange(v);
          setOpen(false);
        }}
      />
    </View>
  );
};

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
  const [picking, setPicking] = useState(false);
  const yesterday = addDays(today, -1);
  const installments = value.installments ?? 1;
  const isOther = value.date !== today && value.date !== yesterday;
  return (
    <>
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
              ? t('{n} pagos de unos {amount}', { n: installments, amount: formatMoney(installmentCents(amountCents, installments, 1)) })
              : t('Con 1, lo pagas completo en el próximo corte')
          }
        />
      )}
      <AppText variant="label">{t('Fecha')}</AppText>
      <Wrap>
        <Chip label={t('Hoy')} selected={value.date === today} onPress={() => onChange({ date: today })} />
        <Chip label={t('Ayer')} selected={value.date === yesterday} onPress={() => onChange({ date: yesterday })} />
        <Chip label={isOther && isValidLocalDate(value.date) ? longDate(value.date, today, 'short') : t('Otra fecha')} selected={isOther} onPress={() => setPicking(true)} />
      </Wrap>
      <ErrorText text={dateError} />
      <DateSheet
        visible={picking}
        title={t('¿Qué día fue?')}
        today={today}
        {...pastDates(today)}
        value={value.date}
        onPick={(date) => {
          setPicking(false);
          onChange({ date });
        }}
        onClose={() => setPicking(false)}
      />
      <TextField label={t('Descripción (opcional)')} value={value.description} onChangeText={(description) => onChange({ description })} maxLength={80} />
      <TextField label={t('Notas (opcional)')} value={value.notes} onChangeText={(notes) => onChange({ notes })} multiline maxLength={500} />
      {isExpense && <ReceiptField name={value.receipt ?? null} onChange={(receipt) => onChange({ receipt })} />}
    </>
  );
};
