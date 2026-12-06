import { addDays } from '@/app/shared/domain/calendar';
import { type Necessity, PAYMENT_METHODS, type PaymentMethod } from '@/app/features/movements/domain/movement';
import { Choice, DateInput, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Chip, Wrap } from '@/app/shared/presentation/components/primitives';
import { formatDate } from '@/app/shared/presentation/format/format';
import { METHOD_LABEL } from './labels';

export const NECESSITY_OPTIONS: readonly { value: Necessity; label: string; icon: string }[] = [
  { value: 'NECESARIO', label: 'Necesario', icon: 'check-decagram-outline' },
  { value: 'OPCIONAL', label: 'Opcional', icon: 'help-rhombus-outline' },
  { value: 'INNECESARIO', label: 'Innecesario', icon: 'close-octagon-outline' },
];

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
      <AppText variant="label">Fecha</AppText>
      <Wrap>
        <Chip label="Hoy" selected={value.date === today} onPress={() => onChange({ date: today })} />
        <Chip label="Ayer" selected={value.date === yesterday} onPress={() => onChange({ date: yesterday })} />
        <Chip label={isOther && value.date ? formatDate(value.date) : 'Otra fecha'} selected={isOther} onPress={() => onChange({ date: '' })} />
      </Wrap>
      {isOther && (
        <DateInput label="Fecha (dd/mm/aaaa)" value={value.date || null} onDate={(d) => onChange({ date: d ?? '' })} error={dateError} />
      )}
      <AppText variant="label">Método de pago</AppText>
      <Choice
        options={PAYMENT_METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] }))}
        value={value.paymentMethod}
        onChange={(paymentMethod) => onChange({ paymentMethod })}
      />
      <TextField label="Descripción (opcional)" value={value.description} onChangeText={(description) => onChange({ description })} maxLength={80} />
      <TextField label="Notas (opcional)" value={value.notes} onChangeText={(notes) => onChange({ notes })} multiline maxLength={500} />
    </>
  );
};
