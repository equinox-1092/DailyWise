import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AccountField } from '@/app/features/accounts/presentation/account-field';
import { type DebtDirection, type DebtView, PERSON_MAX } from '@/app/features/debts/domain/debt';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import type { LocalDate } from '@/app/shared/domain/calendar';
import { anyDate } from '@/app/shared/domain/date-wheel';
import type { Payment } from '@/app/shared/domain/due';
import { newRequestId } from '@/app/shared/domain/request-id';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { EmptyState, ErrorText, LoadError, ProgressBar, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, TextField } from '@/app/shared/presentation/components/inputs';
import { Figure } from '@/app/shared/presentation/components/day-ring';
import { DateField } from '@/app/shared/presentation/components/date-wheel';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { PaymentForm, PaymentList } from '@/app/shared/presentation/components/payments';
import { AppText, Button, Card, Icon, ListGroup, ListRow, Row, Screen, SmallButton } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, longDate } from '@/app/shared/presentation/format/format';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

const EMPTY_ART = require('../../../../../assets/images/empty-debts.webp');

const DebtForm = ({ debt, onDone }: { debt: DebtView | undefined; onDone: () => void }) => {
  const userId = useUserId();
  const today = useToday();
  const { debts, notifier } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const [form, setForm] = useState({
    direction: debt?.direction ?? ('ME_DEBEN' as DebtDirection),
    person: debt?.person ?? '',
    amount: (debt?.amountCents ?? null) as number | null,
    dueDate: (debt?.dueDate ?? null) as LocalDate | null,
    before: debt ? !debt.movesCash : false,
    accountId: debt?.accountId ?? null,
  });
  const [requestId] = useState(newRequestId);
  const [error, setError] = useState<string | null>(null);
  const lent = form.direction === 'ME_DEBEN';
  return (
    <>
      {!debt && (
        <SegmentedControl<DebtDirection>
          options={[
            { value: 'ME_DEBEN', label: t('Presté') },
            { value: 'DEBO', label: t('Me prestaron') },
          ]}
          value={form.direction}
          onChange={(direction) => setForm({ ...form, direction })}
        />
      )}
      <TextField icon="account-outline" label={lent ? t('¿A quién?') : t('¿Quién te prestó?')} value={form.person} onChangeText={(person) => setForm({ ...form, person })} maxLength={PERSON_MAX} />
      <CentsInput label={t('Monto')} cents={form.amount} onCents={(amount) => setForm({ ...form, amount })} />
      <DateField
        label={lent ? t('Te paga el (opcional)') : t('Le pagas el (opcional)')}
        title={lent ? t('¿Cuándo te paga?') : t('¿Cuándo le pagas?')}
        hint={lent ? t('Te avisamos un día antes') : t('Te avisamos un día antes y separamos el dinero')}
        today={today}
        {...anyDate(today)}
        optional
        value={form.dueDate}
        onDate={(dueDate) => setForm({ ...form, dueDate })}
      />
      <Card style={{ padding: 0 }}>
        <ToggleRow
          icon="cash-multiple"
          title={lent ? t('Se lo di antes') : t('Lo recibí antes')}
          detail={lent ? t('No lo restes de mi saldo') : t('No lo sumes a mi saldo')}
          value={form.before}
          onChange={(before) => setForm({ ...form, before })}
        />
      </Card>
      {!form.before && <AccountField title={lent ? t('Sale de') : t('Entra a')} value={form.accountId} onChange={(accountId) => setForm({ ...form, accountId })} />}
      <ErrorText text={error} />
      <SaveButton
        label={t('Guardar')}
        icon="check"
        save={async () => {
          setError(null);
          await debts.save(userId, debt?.id ?? null, {
            direction: form.direction,
            person: form.person,
            amountCents: form.amount ?? -1,
            dueDate: form.dueDate,
            movesCash: !form.before,
            accountId: form.before ? null : form.accountId,
          }, requestId);
          invalidate();
        }}
        onSaved={async () => {
          onDone();
          if (form.dueDate === null) return;
          await notifier.ensurePermission().catch(() => false);
          invalidate();
        }}
        onError={(e) => setError(describeError(e))}
      />
    </>
  );
};

const Avatar = ({ name }: { name: string }) => (
  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.avatar, { backgroundColor: useTheme().surfaceAlt }]}>
    <AppText variant="heading" maxFontSizeMultiplier={1.2}>
      {[...name][0]?.toUpperCase()}
    </AppText>
  </View>
);

/** `inline`: para seguir una frase, sin mayúscula al empezar. */
const whenText = (debt: DebtView, today: LocalDate, inline?: boolean) => {
  if (debt.dueDate === null) return inline ? t('sin fecha') : t('Sin fecha');
  const date = { date: longDate(debt.dueDate, today, 'short') };
  if (debt.dueDate < today) return inline ? t('venció el {date}', date) : t('Venció el {date}', date);
  return inline ? t('vence el {date}', date) : t('Vence el {date}', date);
};

/** Una deuda pendiente: quién, cuándo, cuánto falta y el pago a un toque. */
const DebtRow = ({ debt, today, onPress, onPay }: { debt: DebtView; today: LocalDate; onPress: () => void; onPay: () => void }) => {
  const c = useTheme();
  const late = debt.dueDate !== null && debt.dueDate < today;
  const lent = debt.direction === 'ME_DEBEN';
  const amount = formatMoney(debt.pendingCents);
  return (
    <Row gap={space.md} style={s.debt}>
      <Pressable accessibilityRole="button" accessibilityLabel={[debt.person, amount, whenText(debt, today), t('Ver detalle')].join(', ')} onPress={onPress} style={({ pressed }) => [s.person, pressed && { opacity: 0.6 }]}>
        <Avatar name={debt.person} />
        <View style={{ flex: 1 }}>
          <AppText variant="row" numberOfLines={2}>
            {debt.person}
          </AppText>
          <Row gap={space.xs}>
            {late && <Icon name="alert-circle-outline" size={16} color={c.bad} />}
            <AppText variant="caption" muted={!late} color={late ? c.bad : undefined} style={{ flexShrink: 1 }}>
              {whenText(debt, today)}
            </AppText>
          </Row>
        </View>
      </Pressable>
      <View style={{ alignItems: 'flex-end', gap: space.xs }}>
        <AppText variant="heading" money>
          {amount}
        </AppText>
        <SmallButton label={lent ? t('Me pagó') : t('Pagar')} accessibilityLabel={lent ? t('{name} te pagó', { name: debt.person }) : t('Pagar a {name}', { name: debt.person })} onPress={onPay} />
      </View>
    </Row>
  );
};

const DebtDetail = ({
  debt,
  today,
  onPay,
  onEdit,
  onRemovePayment,
  onReopen,
  onClose,
  onRemove,
}: {
  debt: DebtView;
  today: LocalDate;
  onPay: () => void;
  onEdit: () => void;
  onRemovePayment: (p: Payment) => void;
  onReopen: () => void;
  onClose: () => void;
  onRemove: () => void;
}) => {
  const c = useTheme();
  const lent = debt.direction === 'ME_DEBEN';
  const pending = debt.pendingCents > 0;
  const paid = { amount: formatMoney(debt.paidCents) };
  return (
    <>
      {pending ? (
        <>
          <Figure
            label={lent ? t('Te debe') : t('Le debes')}
            text={formatMoney(debt.pendingCents)}
            detail={debt.paidCents > 0 ? t('de {total}, {when}', { total: formatMoney(debt.amountCents), when: whenText(debt, today, true) }) : whenText(debt, today)}
          />
          {debt.paidCents > 0 && <ProgressBar ratio={debt.paidCents / debt.amountCents} />}
          <Button label={lent ? t('Me pagó') : t('Registrar pago')} icon="check" onPress={onPay} />
        </>
      ) : (
        <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.lg }}>
          <Icon name={debt.closedOn ? 'close-circle-outline' : 'check-circle'} size={72} color={debt.closedOn ? c.textMuted : c.good} />
          <AppText variant="headline" style={{ textAlign: 'center' }}>
            {debt.closedOn ? t('Cerrada sin completar') : t('Pagada por completo')}
          </AppText>
          <AppText muted money>
            {debt.closedOn ? t('Tu saldo quedó igual') : lent ? t('Te devolvió {amount}', paid) : t('Devolviste {amount}', paid)}
          </AppText>
        </View>
      )}
      <PaymentList payments={debt.payments} today={today} onRemove={onRemovePayment} />
      <ListGroup>
        {debt.closedOn === null ? (
          <ListRow icon="pencil-outline" title={t('Editar deuda')} onPress={onEdit} />
        ) : (
          <ListRow icon="restore" title={t('Volver a abrir')} detail={t('Seguirá pendiente lo que faltaba')} arrow={false} onPress={onReopen} />
        )}
        {pending && <ListRow icon="close-circle-outline" title={lent ? t('No me va a pagar') : t('Ya no la debo')} detail={t('Se cierra y tu saldo queda igual')} arrow={false} onPress={onClose} />}
        <ListRow icon="trash-can-outline" iconColor={c.bad} title={t('Eliminar deuda')} detail={t('Deshace lo que movió en tu saldo')} arrow={false} onPress={onRemove} />
      </ListGroup>
    </>
  );
};

/** Quién te debe y a quién le debes. */
export const DebtsScreen = () => {
  const userId = useUserId();
  const today = useToday();
  const { debts } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [sheet, setSheet] = useState<{ kind: 'form' | 'detail' | 'pay' | 'done'; id: number | null } | null>(null);
  const [account, setAccount] = useState<number | null>(null);
  const { data, error, reload } = useAsync(() => debts.list(userId), [userId]);
  const open = data?.find((d) => d.id === sheet?.id);
  const lent = open?.direction === 'ME_DEBEN';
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

  const pending = (direction: DebtDirection) => data?.filter((d) => d.direction === direction && d.pendingCents > 0) ?? [];
  const groups = [
    { title: t('Debes'), items: pending('DEBO') },
    { title: t('Te deben'), items: pending('ME_DEBEN') },
  ];
  const [owe, owed] = groups.map(({ items }) => items.reduce((sum, d) => sum + d.pendingCents, 0));
  const finished = data?.filter((d) => d.pendingCents === 0) ?? [];
  const net = owe - owed;

  return (
    <Screen
      header={<BackHeader title={t('Deudas')} />}
      add={data && data.length > 0 ? { label: t('Agregar deuda'), onPress: () => setSheet({ kind: 'form', id: null }) } : undefined}
      edges={['top', 'bottom']}
    >
      {error ? (
        <LoadError text={t('No pudimos cargar tus deudas.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['figure', 'title', 'group']} />
      ) : data.length === 0 ? (
        <EmptyState
          icon="account-cash-outline"
          art={EMPTY_ART}
          title={t('Sin deudas')}
          body={t('Anota lo que prestas y lo que te prestan. No cuenta como gasto ni como ingreso.')}
          action={{ label: t('Agregar deuda'), onPress: () => setSheet({ kind: 'form', id: null }) }}
        />
      ) : (
        <>
          <Figure
            label={net < 0 ? t('Te deben en total') : t('Debes en total')}
            text={formatMoney(Math.abs(net))}
            detail={owe > 0 && owed > 0 ? (net < 0 ? t('Restando lo que debes') : t('Restando lo que te deben')) : undefined}
          />
          <FirstTimeHint hintKey="deudas" text={t('Prestar baja tu saldo, pero no es un gasto. Vuelve cuando registras el pago.')} />
          {groups.map(
            ({ title, items }) =>
              items.length > 0 && (
                <ListGroup key={title} title={title}>
                  {items.map((d) => (
                    <DebtRow key={d.id} debt={d} today={today} onPress={() => setSheet({ kind: 'detail', id: d.id })} onPay={() => setSheet({ kind: 'pay', id: d.id })} />
                  ))}
                </ListGroup>
              ),
          )}
          {finished.length > 0 && (
            <ListGroup>
              <ListRow icon="check-circle-outline" title={t('Terminadas')} value={String(finished.length)} onPress={() => setSheet({ kind: 'done', id: null })} />
            </ListGroup>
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
              ? t('Nueva deuda')
              : t('Editar deuda')
            : sheet?.kind === 'pay'
              ? lent
                ? t('{name} te pagó', { name: open?.person ?? '' })
                : t('Pagar a {name}', { name: open?.person ?? '' })
              : sheet?.kind === 'done'
                ? t('Terminadas')
                : (open?.person ?? '')
        }
      >
        {sheet?.kind === 'done' ? (
          <ListGroup>
            {finished.map((d) => (
              <ListRow
                key={d.id}
                icon={d.closedOn ? 'close-circle-outline' : 'check-circle-outline'}
                title={d.person}
                detail={d.closedOn ? t('Cerrada sin completar') : t('Pagada por completo')}
                value={formatMoney(d.amountCents)}
                onPress={() => setSheet({ kind: 'detail', id: d.id })}
              />
            ))}
          </ListGroup>
        ) : sheet?.kind === 'form' ? (
          <DebtForm key={sheet.id ?? 'nueva'} debt={open} onDone={close} />
        ) : sheet?.kind === 'pay' && open && open.pendingCents > 0 ? (
          <PaymentForm
            key={open.id}
            options={[{ label: t('Todo'), cents: open.pendingCents }]}
            hint={lent ? t('Entra a tu saldo. No cuenta como ingreso') : t('Sale de tu saldo. No cuenta como gasto')}
            label={(amount) => (lent ? t('Recibí {amount}', { amount }) : t('Pagar {amount}', { amount }))}
            extra={<AccountField title={lent ? t('Entra a') : t('Sale de')} value={account} onChange={setAccount} />}
            onPay={(cents, requestId) => debts.pay(userId, open.id, cents, requestId, account)}
            onDone={() => {
              close();
              invalidate();
            }}
          />
        ) : (
          open && (
            <DebtDetail
              debt={open}
              today={today}
              onPay={() => setSheet({ kind: 'pay', id: open.id })}
              onEdit={() => setSheet({ kind: 'form', id: open.id })}
              onRemovePayment={(p) => void run(() => debts.removePayment(userId, p.id), t('Pago eliminado. Tu saldo se corrigió.'))}
              onReopen={() => void run(() => debts.reopen(userId, open.id), t('Deuda abierta otra vez.'))}
              onClose={() => void run(() => debts.close(userId, open.id), t('Deuda cerrada. Tu saldo queda igual.'), () => debts.reopen(userId, open.id))}
              onRemove={() => void run(() => debts.remove(userId, open.id), t('Deuda eliminada'), () => debts.undoRemove(userId, open.id))}
            />
          )
        )}
      </Sheet>
    </Screen>
  );
};

const s = StyleSheet.create({
  avatar: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  debt: { paddingHorizontal: space.lg, paddingVertical: space.md },
  person: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.md },
});
