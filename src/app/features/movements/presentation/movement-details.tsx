import { addDays } from '@/app/shared/domain/calendar';
import { type Necessity, PAYMENT_METHODS, type PaymentMethod } from '@/app/features/movements/domain/movement';
import { t } from '@/app/shared/i18n';
import { Choice, DateInput, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Chip, type Tone, Wrap } from '@/app/shared/presentation/components/primitives';
import { formatDate } from '@/app/shared/presentation/format/format';
import { METHOD_LABEL, NECESSITY_LABEL } from './labels';

const NECESSITY_LOOK: Record<Necessity, { icon: string; tone: Tone }> = {
  NECESARIO: { icon: 'check-decagram-outline', tone: 'good' },
  OPCIONAL: { icon: 'help-rhombus-outline', tone: 'warn' },
  INNECESARIO: { icon: 'close-octagon-outline', tone: 'bad' },
};
export const necessityOptions = () =>
  (Object.keys(NECESSITY_LOOK) as Necessity[]).map((value) => ({ value, label: t(NECESSITY_LABEL[value]), ...NECESSITY_LOOK[value] }));

const METHOD_ICON: Record<PaymentMethod, string> = {
  EFECTIVO: 'cash',
  YAPE_PLIN: 'cellphone',
  DEBITO: 'credit-card-outline',
  CREDITO: 'credit-card-clock-outline',
};
export const methodOptions = () => PAYMENT_METHODS.map((m) => ({ value: m, label: t(METHOD_LABEL[m]), icon: METHOD_ICON[m] }));

export interface Details {
  date: string;
  paymentMethod: PaymentMethod;
  description: string;
  notes: string;
}

/** Campos secundarios: tienen valores por defecto, así que no suman toques al registro rápido. */
export const MovementDetails = ({
  value,
  onChange,
  today,
  dateError,
}: {
  value: Details;
  onChange: (patch: Partial<Details>) => void;
  today: string;
  dateError?: string;
}) => {
  const yesterday = addDays(today, -1);
  const isOther = value.date !== today && value.date !== yesterday;
  return (
    <>
      <TextField label={t('Descripción (opcional)')} value={value.description} onChangeText={(description) => onChange({ description })} maxLength={80} />
      <AppText variant="label">{t('Método de pago')}</AppText>
      <Choice options={methodOptions()} value={value.paymentMethod} onChange={(paymentMethod) => onChange({ paymentMethod })} />
      <AppText variant="label">{t('Fecha')}</AppText>
      <Wrap>
        <Chip label={t('Hoy')} selected={value.date === today} onPress={() => onChange({ date: today })} />
        <Chip label={t('Ayer')} selected={value.date === yesterday} onPress={() => onChange({ date: yesterday })} />
        <Chip label={isOther && value.date ? formatDate(value.date) : t('Otra fecha')} selected={isOther} onPress={() => onChange({ date: '' })} />
      </Wrap>
      {isOther && <DateInput label={t('Fecha (dd/mm/aaaa)')} value={value.date || null} onDate={(d) => onChange({ date: d ?? '' })} error={dateError} />}
      <TextField label={t('Notas (opcional)')} value={value.notes} onChangeText={(notes) => onChange({ notes })} multiline maxLength={500} />
    </>
  );
};
