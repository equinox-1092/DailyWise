import { useState } from 'react';
import { View } from 'react-native';
import type { CardView } from '@/app/features/cards/application/cards';
import { CARD_NAME_MAX, withoutDigits } from '@/app/features/cards/domain/credit-card';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import type { Payment } from '@/app/shared/domain/due';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { EmptyState, ErrorText, LoadError, Notice, Pill, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, TextField } from '@/app/shared/presentation/components/inputs';
import { PaymentForm, PaymentList } from '@/app/shared/presentation/components/payments';
import { AppText, Button, Card, IconTile, ListRow, PressCard, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatDate, formatMoney, plural } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

const EMPTY_ART = require('../../../../../assets/images/empty-cards.webp');

const CardForm = ({ card, onDone }: { card: CardView | undefined; onDone: () => void }) => {
  const userId = useUserId();
  const { cards, notifier } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const [form, setForm] = useState({
    name: card?.name ?? '',
    closingDay: card ? String(card.closingDay) : '',
    dueDay: card ? String(card.dueDay) : '',
    opening: (card?.openingCents || null) as number | null,
  });
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <TextField label={t('Nombre')} hint={t('Banco o color. No acepta números: nunca escribas el de tu tarjeta.')} value={form.name} onChangeText={(name) => setForm({ ...form, name: withoutDigits(name) })} maxLength={CARD_NAME_MAX} />
      <TextField
        label={t('Día de corte')}
        hint={t('Cuándo cierra tu estado de cuenta. Usa 31 para fin de mes.')}
        keyboardType="number-pad"
        maxLength={2}
        value={form.closingDay}
        onChangeText={(closingDay) => setForm({ ...form, closingDay })}
      />
      <TextField
        label={t('Día de pago')}
        hint={t('Hasta cuándo puedes pagar cada mes.')}
        keyboardType="number-pad"
        maxLength={2}
        value={form.dueDay}
        onChangeText={(dueDay) => setForm({ ...form, dueDay })}
      />
      <CentsInput
        label={t('Ya debía (opcional)')}
        cents={form.opening}
        onCents={(opening) => setForm({ ...form, opening })}
        hint={t('Compras de antes que no registraste aquí. Toca en tu primera fecha de pago.')}
      />
      <ErrorText text={error} />
      <SaveButton
        label={t('Guardar')}
        icon="check"
        save={async () => {
          setError(null);
          await cards.save(userId, card?.id ?? null, {
            name: form.name,
            closingDay: Number(form.closingDay),
            dueDay: Number(form.dueDay),
            openingCents: form.opening ?? 0,
          });
          invalidate();
        }}
        onSaved={async () => {
          onDone();
          // Igual que en los pagos fijos: el permiso se pide cuando ya hay algo que avisar.
          await notifier.ensurePermission().catch(() => false);
          invalidate();
        }}
        onError={(e) => setError(describeError(e))}
      />
    </>
  );
};

const CardDetail = ({
  card,
  today,
  onPay,
  onEdit,
  onRemove,
  onRemovePayment,
}: {
  card: CardView;
  today: string;
  onPay: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onRemovePayment: (p: Payment) => void;
}) => (
  <>
    <AppText muted>{t('Lo que compres hasta el {date} entra en este corte.', { date: formatDate(card.closesOn) })}</AppText>
    {card.dues.length > 0 ? (
      <View>
        <AppText variant="label">{t('Lo que viene')}</AppText>
        {card.dues.map((d) => (
          <ListRow
            key={d.dueDate}
            icon={d.dueDate < today ? 'alert-circle-outline' : 'calendar-clock'}
            tone={d.dueDate < today ? 'bad' : 'neutral'}
            title={formatMoney(d.pendingCents)}
            detail={d.dueDate < today ? t('Venció el {date}', { date: formatDate(d.dueDate) }) : t('Vence el {date}', { date: formatDate(d.dueDate) })}
          />
        ))}
      </View>
    ) : (
      <Notice tone="good" icon="check-circle-outline" text={t('No debes nada en esta tarjeta.')} />
    )}
    <PaymentList payments={card.payments} onRemove={onRemovePayment} />
    {card.debtCents > 0 && <Button label={t('Registrar pago')} icon="cash-check" onPress={onPay} />}
    <Button label={t('Editar tarjeta')} icon="pencil-outline" kind="secondary" onPress={onEdit} />
    <Button label={t('Eliminar tarjeta')} icon="trash-can-outline" kind="dangerSoft" onPress={onRemove} />
  </>
);

/** Tarjetas de crédito: qué se debe, cuándo toca y sus pagos. */
export const CardsScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const today = useToday();
  const { cards } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [sheet, setSheet] = useState<{ kind: 'form' | 'detail' | 'pay'; id: number | null } | null>(null);
  const { data, error, reload } = useAsync(() => cards.list(userId), [userId]);
  const open = data?.find((x) => x.id === sheet?.id);
  const close = () => setSheet(null);

  const run = async (action: () => Promise<unknown>, message: string, undo?: () => Promise<unknown>) => {
    close();
    try {
      await action();
      invalidate();
      showToast({ message, tone: 'neutral', ...(undo && { actionLabel: t('Deshacer'), onAction: () => undo().then(invalidate) }) });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };
  const debt = data?.reduce((sum, x) => sum + x.debtCents, 0) ?? 0;

  return (
    <Screen header={<BackHeader title={t('Tarjetas de crédito')} />} edges={['top', 'bottom']}>
      {error ? (
        <LoadError text={t('No pudimos cargar tus tarjetas.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['total', 'button', 'item', 'item']} />
      ) : data.length === 0 ? (
        <EmptyState
          icon="credit-card-clock-outline"
          art={EMPTY_ART}
          title={t('Sin tarjetas')}
          body={t('Un gasto con tarjeta baja tu saldo cuando la pagas, no el día de la compra.')}
          action={{ label: t('Agregar tarjeta'), onPress: () => setSheet({ kind: 'form', id: null }) }}
        />
      ) : (
        <>
          <FirstTimeHint hintKey="tarjetas" text={t('Al registrar un gasto, elige Crédito y tu tarjeta. Apartamos el dinero para la fecha de pago.')} />
          <Card tone="primary">
            <AppText color={c.onPrimarySoft}>{t('Debes en total')}</AppText>
            <AppText variant="headline" money color={c.onPrimarySoft}>
              {formatMoney(debt)}
            </AppText>
          </Card>
          <Button label={t('Agregar tarjeta')} icon="plus" onPress={() => setSheet({ kind: 'form', id: null })} />
          {data.map((x) => {
            const late = x.next !== null && x.next.dueDate < today;
            return (
              <PressCard key={x.id} onPress={() => setSheet({ kind: 'detail', id: x.id })}>
                <Row gap={space.md}>
                  <IconTile icon="credit-card-clock-outline" tone={late ? 'bad' : 'primary'} round />
                  <View style={{ flex: 1 }}>
                    <AppText variant="heading" numberOfLines={2}>
                      {x.name}
                    </AppText>
                    <AppText variant="caption" muted>
                      {x.next === null
                        ? t('Cierra el {date}', { date: formatDate(x.closesOn) })
                        : late
                          ? t('Venció el {date}', { date: formatDate(x.next.dueDate) })
                          : t('Vence el {date}', { date: formatDate(x.next.dueDate) })}
                    </AppText>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: space.xs }}>
                    <AppText variant="heading" money>
                      {formatMoney(x.next?.pendingCents ?? 0)}
                    </AppText>
                    {x.next === null ? (
                      <Pill tone="good" icon="check-circle-outline" text={t('Al día')} />
                    ) : late ? (
                      <Pill tone="bad" icon="alert-circle-outline" text={t('Vencido')} />
                    ) : (
                      x.dues.length > 1 && <Pill tone="neutral" icon="calendar-multiple" text={plural(x.dues.length, t('pago'), t('pagos'))} />
                    )}
                  </View>
                </Row>
              </PressCard>
            );
          })}
          <Notice icon="information-outline" text={t('No calculamos intereses. Si tu banco te cobra, regístralos como un gasto con la tarjeta.')} />
        </>
      )}
      <Sheet
        visible={sheet !== null && (sheet.id === null || open !== undefined)}
        onClose={close}
        title={
          sheet?.kind === 'form'
            ? sheet.id === null
              ? t('Nueva tarjeta')
              : t('Editar tarjeta')
            : sheet?.kind === 'pay'
              ? t('Pagar {name}', { name: open?.name ?? '' })
              : (open?.name ?? '')
        }
      >
        {sheet?.kind === 'form' ? (
          <CardForm key={sheet.id ?? 'nueva'} card={open} onDone={close} />
        ) : sheet?.kind === 'pay' && open?.next ? (
          <PaymentForm
            key={open.id}
            options={[
              { label: t('Próximo pago'), cents: open.next.pendingCents },
              ...(open.dues.length > 1 ? [{ label: t('Todo'), cents: open.debtCents }] : []),
            ]}
            hint={t('Sale de tu saldo hoy. Las compras ya las registraste: no cuenta como gasto.')}
            label={(amount) => t('Pagar {amount}', { amount })}
            onPay={(cents) => cards.pay(userId, open.id, cents)}
            onDone={() => {
              close();
              invalidate();
            }}
          />
        ) : (
          open && (
            <CardDetail
              card={open}
              today={today}
              onPay={() => setSheet({ kind: 'pay', id: open.id })}
              onEdit={() => setSheet({ kind: 'form', id: open.id })}
              onRemove={() => void run(() => cards.remove(userId, open.id), t('{name} eliminado.', { name: open.name }), () => cards.undoRemove(userId, open.id))}
              onRemovePayment={(p) => void run(() => cards.removePayment(userId, p.id), t('Pago eliminado. Tu saldo se corrigió.'))}
            />
          )
        )}
      </Sheet>
    </Screen>
  );
};
