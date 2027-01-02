import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { AccountField } from '@/app/features/accounts/presentation/account-field';
import type { CardView } from '@/app/features/cards/application/cards';
import { CARD_NAME_MAX, withoutDigits } from '@/app/features/cards/domain/credit-card';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import { monthOf } from '@/app/shared/domain/calendar';
import type { Payment } from '@/app/shared/domain/due';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { EmptyState, ErrorText, LoadError, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, TextField } from '@/app/shared/presentation/components/inputs';
import { BigAmount, Figure } from '@/app/shared/presentation/components/day-ring';
import { DayField } from '@/app/shared/presentation/components/date-wheel';
import { PaymentForm, PaymentList } from '@/app/shared/presentation/components/payments';
import { AppText, Button, Icon, ListGroup, ListRow, Press, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, longDate, monthInText } from '@/app/shared/presentation/format/format';
import { layout, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

const EMPTY_ART = require('../../../../../assets/images/empty-cards.webp');

const CardForm = ({ card, onDone }: { card: CardView | undefined; onDone: () => void }) => {
  const userId = useUserId();
  const { cards, notifier } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const [form, setForm] = useState({
    name: card?.name ?? '',
    closingDay: card?.closingDay ?? null,
    dueDay: card?.dueDay ?? null,
    opening: (card?.openingCents || null) as number | null,
  });
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <TextField icon="credit-card-outline" label={t('Nombre')} hint={t('Banco o color, nunca el número')} value={form.name} onChangeText={(name) => setForm({ ...form, name: withoutDigits(name) })} maxLength={CARD_NAME_MAX} />
      <DayField label={t('Día de corte')} title={t('¿Qué día es tu corte?')} hint={t('Cuando cierra tu estado de cuenta')} value={form.closingDay} onDay={(closingDay) => setForm({ ...form, closingDay })} />
      <DayField label={t('Día de pago')} title={t('¿Hasta qué día pagas?')} value={form.dueDay} onDay={(dueDay) => setForm({ ...form, dueDay })} />
      <CentsInput
        label={t('Ya debía (opcional)')}
        cents={form.opening}
        onCents={(opening) => setForm({ ...form, opening })}
        hint={t('Compras de antes que no anotaste aquí')}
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

/** Hasta cuándo se paga, o que ya venció. */
const dueText = (dueDate: string, today: string) => {
  const date = { date: longDate(dueDate, today, 'short') };
  return dueDate < today ? t('Venció el {date}', date) : t('Paga hasta el {date}', date);
};

/** La tarjeta como objeto: su nombre y lo próximo que toca pagar. */
const CardFace = ({ card, today, onPress }: { card: CardView; today: string; onPress: () => void }) => {
  const c = useTheme();
  const { width } = useWindowDimensions();
  const amount = formatMoney(card.next?.pendingCents ?? 0);
  const label = card.next ? t('Debes') : t('Al día');
  const when = card.next ? dueText(card.next.dueDate, today) : card.creditCents > 0 ? t('Tienes {amount} a tu favor', { amount: formatMoney(card.creditCents) }) : t('No debes nada en esta tarjeta');
  const late = card.next !== null && card.next.dueDate < today;
  return (
    <Press accessibilityLabel={[card.name, label, amount, when, t('Ver detalle')].join(', ')} onPress={onPress} style={[s.face, { backgroundColor: c.scene, borderColor: c.sceneEdge }]}>
      <Row>
        <AppText variant="title" color={c.onScene} numberOfLines={2} style={{ flex: 1 }}>
          {card.name}
        </AppText>
        <Icon name="credit-card-outline" size={28} color={c.onScene} />
      </Row>
      <View style={{ alignItems: 'flex-start' }}>
        <AppText variant="note" color={c.sceneMuted}>
          {label}
        </AppText>
        <BigAmount text={amount} size={40} width={Math.min(width, layout.formMax) - 2 * space.page - 2 * space.page} color={c.onScene} />
        <Row gap={space.xs + 2}>
          {late && <Icon name="alert-circle-outline" size={18} color={c.onScene} />}
          <AppText variant="note" color={late ? c.onScene : c.sceneMuted}>
            {when}
          </AppText>
        </Row>
      </View>
    </Press>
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
}) => {
  const [next, ...later] = card.dues;
  return (
    <>
      {next ? (
        <>
          <Figure
            label={next.dueDate < today ? t('Vencido') : t('Próximo pago')}
            text={formatMoney(next.pendingCents)}
            detail={later.length > 0 ? t('{due}, de {total} en total', { due: dueText(next.dueDate, today), total: formatMoney(card.debtCents) }) : dueText(next.dueDate, today)}
          />
          <Button label={t('Registrar pago')} icon="check" onPress={onPay} />
        </>
      ) : (
        <Figure label={t('Al día')} text={formatMoney(0)} detail={card.creditCents > 0 ? t('Pagaste {amount} de más. Cubrirán tus próximas compras', { amount: formatMoney(card.creditCents) }) : t('No debes nada en esta tarjeta')} />
      )}
      {later.length > 0 && (
        <ListGroup title={t('Lo que viene')}>
          {later.map((d) => (
            <ListRow
              key={d.dueDate}
              icon={d.dueDate < today ? 'alert-circle-outline' : 'calendar-blank-outline'}
              tone={d.dueDate < today ? 'bad' : undefined}
              title={longDate(d.dueDate, today, 'short')}
              detail={d.dueDate < today ? t('Vencido') : undefined}
              right={
                <AppText variant="heading" money>
                  {formatMoney(d.pendingCents)}
                </AppText>
              }
            />
          ))}
        </ListGroup>
      )}
      <PaymentList payments={card.payments} today={today} onRemove={onRemovePayment} />
      <CardFacts card={card} today={today} />
      <AppText variant="note" muted style={{ textAlign: 'center' }}>
        {t('No calculamos intereses. Si tu banco te cobra, anótalos como gasto.')}
      </AppText>
      <Button label={t('Editar tarjeta')} icon="pencil-outline" kind="neutral" onPress={onEdit} />
      <Button label={t('Eliminar tarjeta')} kind="dangerGhost" onPress={onRemove} />
    </>
  );
};

const CardFacts = ({ card, today }: { card: CardView; today: string }) => (
  <ListGroup>
    <ListRow
      icon="calendar-blank-outline"
      title={t('Cierra el {date}', { date: longDate(card.closesOn, today, 'short') })}
      detail={t('Lo que compres después se paga en {month}', { month: monthInText(monthOf(card.laterDue), monthOf(today)) })}
    />
    <ListRow icon="shield-check-outline" title={t('Pagarla no es otro gasto')} detail={t('Separamos el dinero antes de la fecha de pago')} />
  </ListGroup>
);

/** Tarjetas de crédito: qué se debe, cuándo toca y sus pagos. */
export const CardsScreen = () => {
  const userId = useUserId();
  const today = useToday();
  const { cards } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [sheet, setSheet] = useState<{ kind: 'form' | 'detail' | 'pay'; id: number | null } | null>(null);
  const [account, setAccount] = useState<number | null>(null);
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
  // La que toca pagar primero va arriba, con el botón a la mano.
  const list = [...(data ?? [])].sort((a, b) => ((a.next?.dueDate ?? '9999') < (b.next?.dueDate ?? '9999') ? -1 : 1));
  const [first] = list;

  return (
    <Screen
      header={<BackHeader title={t('Tarjetas')} />}
      add={list.length > 0 ? { label: t('Agregar tarjeta'), onPress: () => setSheet({ kind: 'form', id: null }) } : undefined}
      edges={['top', 'bottom']}
    >
      {error ? (
        <LoadError text={t('No pudimos cargar tus tarjetas.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['bank', 'button', 'group']} />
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
          {list.length > 1 && debt > 0 && <Figure label={t('Debes en total')} text={formatMoney(debt)} />}
          {list.map((x) => (
            <View key={x.id} style={{ gap: space.md }}>
              <CardFace card={x} today={today} onPress={() => setSheet({ kind: 'detail', id: x.id })} />
              {x === first && x.debtCents > 0 && <Button label={t('Registrar pago')} icon="check" onPress={() => setSheet({ kind: 'pay', id: x.id })} />}
            </View>
          ))}
          {list.length === 1 && (
            <>
              <CardFacts card={first} today={today} />
              <Button label={t('Ver lo que viene y editar')} kind="ghost" onPress={() => setSheet({ kind: 'detail', id: first.id })} />
            </>
          )}
        </>
      )}
      <Sheet
        full={sheet?.kind !== 'pay'}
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
            hint={t('Sale de tu saldo. No cuenta como gasto otra vez')}
            label={(amount) => t('Pagar {amount}', { amount })}
            extra={<AccountField title={t('Sale de')} value={account} onChange={setAccount} />}
            onPay={(cents, requestId) => cards.pay(userId, open.id, cents, requestId, account)}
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
              onRemove={() => void run(() => cards.remove(userId, open.id), open.creditCents > 0 ? t('{name} eliminado. Si te devuelven los {amount} a favor, regístralos como ingreso.', { name: open.name, amount: formatMoney(open.creditCents) }) : t('{name} eliminado.', { name: open.name }), () => cards.undoRemove(userId, open.id))}
              onRemovePayment={(p) => void run(() => cards.removePayment(userId, p.id), t('Pago eliminado. Tu saldo se corrigió.'))}
            />
          )
        )}
      </Sheet>
    </Screen>
  );
};

const s = StyleSheet.create({
  face: { minHeight: 196, borderRadius: radius.lg, borderWidth: 1, padding: space.page, justifyContent: 'space-between', gap: space.lg },
});
