import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { AccountField } from '@/app/features/accounts/presentation/account-field';
import { addDays, isValidLocalDate } from '@/app/shared/domain/calendar';
import { pastDates } from '@/app/shared/domain/date-wheel';
import { INSTALLMENTS_MAX, installmentCents } from '@/app/features/cards/domain/credit-card';
import { DESCRIPTION_MAX, type GeoPoint, type Necessity, type PaymentMethod } from '@/app/features/movements/domain/movement';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { Choice, NumberField } from '@/app/shared/presentation/components/inputs';
import { DateSheet } from '@/app/shared/presentation/components/date-wheel';
import { ErrorText, Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Chip, Icon, IconButton, ListGroup, ListRow, RowMark, type Tone } from '@/app/shared/presentation/components/primitives';
import { formatMoney, longDate } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { METHOD_LABEL, NECESSITY_LABEL } from './labels';
import { METHOD_ICON, MethodPicker } from './method-picker';
import { PlaceField } from './place-field';
import { ReceiptField } from './receipt-field';
import { TextRow } from './text-row';

const NECESSITY_LOOK: Record<Necessity, { icon: string; tone: Tone }> = {
  NECESARIO: { icon: 'check-decagram-outline', tone: 'good' },
  OPCIONAL: { icon: 'help-rhombus-outline', tone: 'warn' },
  INNECESARIO: { icon: 'close-octagon-outline', tone: 'bad' },
};
const necessityOptions = () => (Object.keys(NECESSITY_LOOK) as Necessity[]).map((value) => ({ value, label: t(NECESSITY_LABEL[value]), ...NECESSITY_LOOK[value] }));

/** La pregunta con su respuesta; al tocarla se elige en una hoja. `marked`: con el icono en su círculo. */
export const NecessityRow = ({ value, onChange, marked }: { value: Necessity | null; onChange: (value: Necessity) => void; marked?: boolean }) => {
  const [open, setOpen] = useState(false);
  const look = value && NECESSITY_LOOK[value];
  return (
    <>
      <ListRow
        icon={look?.icon ?? 'help-rhombus-outline'}
        tone={value === null || value === 'NECESARIO' ? undefined : look?.tone}
        filled={marked ? value !== null : undefined}
        title={t('¿Era necesario?')}
        value={value ? t(NECESSITY_LABEL[value]) : t('Elegir')}
        onPress={() => setOpen(true)}
      />
      <Sheet visible={open} title={t('¿Era necesario?')} onClose={() => setOpen(false)}>
        <Choice
          options={necessityOptions()}
          value={value}
          onChange={(v) => {
            onChange(v);
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
};

export interface Details {
  date: string;
  paymentMethod: PaymentMethod;
  description: string;
  place?: string;
  placeAt?: GeoPoint | null;
  notes: string;
  cardId?: number | null;
  accountId?: number | null;
  installments?: number;
  receipt?: string | null;
}

/** Ya hay algo escrito o una foto: los campos opcionales se muestran desde el principio. */
export const hasExtras = (d: Pick<Details, 'description' | 'place' | 'notes' | 'receipt'>) => Boolean(d.description || d.place || d.notes || d.receipt);

/** Lo que tiene un valor por defecto está siempre a la vista; lo opcional, detrás de "Agregar detalles". Nada suma toques al registro rápido. */
export const MovementDetails = ({
  value,
  onChange,
  today,
  dateError,
  amountCents,
  isExpense,
  lead,
  necessity,
  open,
  onOpen,
}: {
  value: Details;
  onChange: (patch: Partial<Details>) => void;
  today: string;
  dateError?: string;
  /** Para decir cuánto sale cada cuota. */
  amountCents: number;
  isExpense: boolean;
  /** Fila propia de la pantalla, antes de las demás ("Es mi sueldo"). */
  lead?: ReactNode;
  necessity?: ReactNode;
  /** Con los campos opcionales a la vista. */
  open: boolean;
  onOpen: () => void;
}) => {
  const [picking, setPicking] = useState(false);
  const yesterday = addDays(today, -1);
  const installments = value.installments ?? 1;
  const isOther = value.date !== today && value.date !== yesterday;
  const c = useTheme();
  const [paying, setPaying] = useState(false);
  const { cards } = useContainer();
  const userId = useUserId();
  const card = (useAsync(() => cards.active(userId), [userId]).data ?? []).find((x) => x.id === value.cardId);
  const byCard = isExpense && value.paymentMethod === 'CREDITO';
  const method = [t(METHOD_LABEL[value.paymentMethod]), byCard && card?.name, byCard && card && installments > 1 && t('{n} cuotas', { n: installments })].filter(Boolean).join(', ');
  return (
    <>
      <ListGroup marked>
        {lead}
        <ListRow filled icon={METHOD_ICON[value.paymentMethod]} title={isExpense ? t('Pago') : t('Cobro')} value={method} onPress={() => setPaying(true)} />
        {/* Con tarjeta no sale de ninguna cuenta: eso se elige al pagarla. */}
        {!(byCard && value.cardId != null) && <AccountField row title={isExpense ? t('Sale de') : t('Entra a')} value={value.accountId ?? null} onChange={(accountId) => onChange({ accountId })} />}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingLeft: space.lg, paddingRight: space.sm, paddingVertical: space.sm }}>
          <RowMark on icon="calendar-blank-outline" />
          {/* Con letra grande los botones bajan, alineados con el texto. */}
          <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: space.sm }}>
            <AppText variant="row">{t('Fecha')}</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              {isOther ? (
                <Chip tight icon="calendar-edit" label={isValidLocalDate(value.date) ? longDate(value.date, today, 'short') : t('Otra fecha')} selected onPress={() => setPicking(true)} />
              ) : (
                <>
                  <Chip tight label={t('Hoy')} selected={value.date === today} onPress={() => onChange({ date: today })} />
                  <Chip tight label={t('Ayer')} selected={value.date === yesterday} onPress={() => onChange({ date: yesterday })} />
                  <IconButton icon="calendar-edit" label={t('Otra fecha')} color={c.primary} onPress={() => setPicking(true)} />
                </>
              )}
            </View>
          </View>
        </View>
        {necessity}
        {!open && (
          <ListRow
            filled={false}
            icon="plus"
            title={t('Agregar detalles')}
            detail={isExpense ? t('Descripción, lugar y foto') : t('Descripción y notas')}
            right={<Icon name="chevron-down" size={20} color={c.textMuted} />}
            arrow={false}
            onPress={onOpen}
          />
        )}
      </ListGroup>
      <ErrorText text={dateError} />
      {open && (
        <ListGroup marked>
          <TextRow icon="text-short" label={t('Descripción')} value={value.description} onChangeText={(description) => onChange({ description })} maxLength={DESCRIPTION_MAX} />
          {isExpense ? (
            <PlaceField row label={t('Lugar')} place={value.place ?? ''} at={value.placeAt ?? null} receipt={value.receipt} onChange={onChange} />
          ) : (
            <TextRow icon="account-outline" label={t('Quién te pagó')} value={value.place ?? ''} onChangeText={(place) => onChange({ place })} maxLength={DESCRIPTION_MAX} />
          )}
          <TextRow icon="note-text-outline" label={t('Notas')} value={value.notes} onChangeText={(notes) => onChange({ notes })} lines maxLength={500} />
          {isExpense && <ReceiptField name={value.receipt ?? null} onChange={(receipt) => onChange({ receipt })} />}
        </ListGroup>
      )}
      <Sheet visible={paying} title={isExpense ? t('¿Cómo pagaste?') : t('¿Cómo lo recibiste?')} onClose={() => setPaying(false)}>
        <MethodPicker
          hideLabel
          method={value.paymentMethod}
          cardId={value.cardId ?? null}
          isExpense={isExpense}
          onChange={(paymentMethod, cardId) => {
            onChange({ paymentMethod, cardId });
            if (paymentMethod !== 'CREDITO' || !isExpense) setPaying(false);
          }}
        />
        {byCard && value.cardId != null && (
          <NumberField
            unit="n"
            max={INSTALLMENTS_MAX}
            label={t('Cuotas')}
            value={installments}
            onValue={(n) => onChange({ installments: n || 1 })}
            hint={installments > 1 && installments <= INSTALLMENTS_MAX && amountCents >= installments ? t('{n} pagos de unos {amount}', { n: installments, amount: formatMoney(installmentCents(amountCents, installments, 1)) }) : t('Con 1, lo pagas completo en el próximo corte')}
          />
        )}
        {byCard && <Button label={t('Listo')} onPress={() => setPaying(false)} />}
      </Sheet>
      <DateSheet
        visible={picking}
        title={t('¿Qué día fue?')}
        today={today}
        {...pastDates(today)}
        shortcuts={[{ label: t('Hoy'), date: today }, { label: t('Ayer'), date: yesterday }]}
        value={value.date}
        onPick={(date) => {
          setPicking(false);
          onChange({ date });
        }}
        onClose={() => setPicking(false)}
      />
    </>
  );
};
