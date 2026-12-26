import { useState } from 'react';
import { View } from 'react-native';
import { type DebtDirection, type DebtView, PERSON_MAX } from '@/app/features/debts/domain/debt';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { FirstTimeHint } from '@/app/main/session/shell-ui';
import type { LocalDate } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { EmptyState, ErrorText, LoadError, Pill, ProgressBar, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, Checkbox, Choice, DateInput, TextField } from '@/app/shared/presentation/components/inputs';
import { PaymentForm, PaymentList } from '@/app/shared/presentation/components/payments';
import { AppText, Button, Card, IconTile, PressCard, Row, Screen, SectionTitle } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatDate, formatMoney } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

const EMPTY_ART = require('../../../../../assets/images/empty-debts.webp');

const DIRECTION_ICON: Record<DebtDirection, string> = { ME_DEBEN: 'arrow-top-right', DEBO: 'arrow-bottom-left' };

const DebtForm = ({ debt, onDone }: { debt: DebtView | undefined; onDone: () => void }) => {
  const userId = useUserId();
  const { debts, notifier } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const [form, setForm] = useState({
    direction: debt?.direction ?? ('ME_DEBEN' as DebtDirection),
    person: debt?.person ?? '',
    amount: (debt?.amountCents ?? null) as number | null,
    dueDate: (debt?.dueDate ?? null) as LocalDate | null,
    before: debt ? !debt.movesCash : false,
  });
  const [error, setError] = useState<string | null>(null);
  const lent = form.direction === 'ME_DEBEN';
  return (
    <>
      {!debt && (
        <Choice<DebtDirection>
          options={[
            { value: 'ME_DEBEN', label: t('Presté'), icon: DIRECTION_ICON.ME_DEBEN },
            { value: 'DEBO', label: t('Me prestaron'), icon: DIRECTION_ICON.DEBO },
          ]}
          value={form.direction}
          onChange={(direction) => setForm({ ...form, direction })}
        />
      )}
      <TextField label={lent ? t('¿A quién?') : t('¿Quién te prestó?')} value={form.person} onChangeText={(person) => setForm({ ...form, person })} maxLength={PERSON_MAX} />
      <CentsInput label={t('Monto')} cents={form.amount} onCents={(amount) => setForm({ ...form, amount })} />
      <DateInput
        label={lent ? t('Te paga el (opcional)') : t('Le pagas el (opcional)')}
        hint={lent ? t('Te avisamos un día antes.') : t('Te avisamos un día antes y apartamos el dinero.')}
        value={form.dueDate}
        onDate={(dueDate) => setForm({ ...form, dueDate })}
      />
      <Checkbox
        label={lent ? t('Se lo di antes: no lo restes de mi saldo') : t('Lo recibí antes: no lo sumes a mi saldo')}
        checked={form.before}
        onChange={(before) => setForm({ ...form, before })}
      />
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
          });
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

const DebtCard = ({ debt, today, onPress }: { debt: DebtView; today: LocalDate; onPress: () => void }) => {
  const done = debt.pendingCents === 0;
  const late = !done && debt.dueDate !== null && debt.dueDate < today;
  return (
    <PressCard onPress={onPress}>
      <Row gap={space.md}>
        <IconTile icon={DIRECTION_ICON[debt.direction]} tone={late ? 'bad' : done ? 'neutral' : 'primary'} round />
        <View style={{ flex: 1 }}>
          <AppText variant="heading" numberOfLines={2}>
            {debt.person}
          </AppText>
          <AppText variant="caption" muted>
            {done || debt.dueDate === null
              ? formatDate(debt.createdOn)
              : late
                ? t('Venció el {date}', { date: formatDate(debt.dueDate) })
                : t('Vence el {date}', { date: formatDate(debt.dueDate) })}
          </AppText>
        </View>
        <View style={{ alignItems: 'flex-end', gap: space.xs }}>
          <AppText variant="heading" money>
            {formatMoney(done ? debt.amountCents : debt.pendingCents)}
          </AppText>
          {late && <Pill tone="bad" icon="alert-circle-outline" text={t('Vencido')} />}
          {done && (debt.closedOn ? <Pill tone="neutral" icon="close-circle-outline" text={t('Cerrada')} /> : <Pill tone="good" icon="check-circle-outline" text={t('Pagado')} />)}
        </View>
      </Row>
      {!done && debt.paidCents > 0 && (
        <View style={{ gap: space.xs }}>
          <ProgressBar ratio={debt.paidCents / debt.amountCents} />
          <AppText variant="caption" muted money>
            {t('Pagado {paid} de {total}', { paid: formatMoney(debt.paidCents), total: formatMoney(debt.amountCents) })}
          </AppText>
        </View>
      )}
    </PressCard>
  );
};

/** Quién te debe y a quién le debes. */
export const DebtsScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const today = useToday();
  const { debts } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [sheet, setSheet] = useState<{ kind: 'form' | 'detail' | 'pay'; id: number | null } | null>(null);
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
    { title: t('Te deben'), items: pending('ME_DEBEN') },
    { title: t('Debes'), items: pending('DEBO') },
    { title: t('Terminadas'), items: data?.filter((d) => d.pendingCents === 0) ?? [] },
  ];

  return (
    <Screen header={<BackHeader title={t('Deudas y préstamos')} />} edges={['top', 'bottom']}>
      {error ? (
        <LoadError text={t('No pudimos cargar tus deudas.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['total', 'button', 'title', 'item', 'item']} />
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
          <FirstTimeHint hintKey="deudas" text={t('Prestar baja tu saldo, pero no es un gasto. Vuelve cuando registras el pago.')} />
          <Card tone="primary">
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              {groups.slice(0, 2).map(({ title, items }) => (
                <View key={title} style={{ flex: 1 }}>
                  <AppText color={c.onPrimarySoft}>{title}</AppText>
                  <AppText variant="title" money numberOfLines={1} adjustsFontSizeToFit color={c.onPrimarySoft}>
                    {formatMoney(items.reduce((sum, d) => sum + d.pendingCents, 0))}
                  </AppText>
                </View>
              ))}
            </Row>
          </Card>
          <Button label={t('Agregar deuda')} icon="plus" onPress={() => setSheet({ kind: 'form', id: null })} />
          {groups.map(
            ({ title, items }) =>
              items.length > 0 && (
                <View key={title} style={{ gap: space.md }}>
                  <SectionTitle title={title} />
                  {items.map((d) => (
                    <DebtCard key={d.id} debt={d} today={today} onPress={() => setSheet({ kind: 'detail', id: d.id })} />
                  ))}
                </View>
              ),
          )}
        </>
      )}
      <Sheet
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
              : (open?.person ?? '')
        }
      >
        {sheet?.kind === 'form' ? (
          <DebtForm key={sheet.id ?? 'nueva'} debt={open} onDone={close} />
        ) : sheet?.kind === 'pay' && open && open.pendingCents > 0 ? (
          <PaymentForm
            key={open.id}
            options={[{ label: t('Todo'), cents: open.pendingCents }]}
            hint={lent ? t('Entra a tu saldo hoy. No cuenta como ingreso.') : t('Sale de tu saldo hoy. No cuenta como gasto.')}
            label={(amount) => (lent ? t('Recibí {amount}', { amount }) : t('Pagar {amount}', { amount }))}
            onPay={(cents) => debts.pay(userId, open.id, cents)}
            onDone={() => {
              close();
              invalidate();
            }}
          />
        ) : (
          open && (
            <>
              <AppText muted>
                {open.pendingCents > 0
                  ? t('Faltan {left} de {total}.', { left: formatMoney(open.pendingCents), total: formatMoney(open.amountCents) })
                  : open.closedOn
                    ? t('Se cerró sin completar el pago. Tu saldo quedó igual.')
                    : t('Pagada por completo.')}
              </AppText>
              {open.pendingCents > 0 && (
                <Button label={lent ? t('Me pagó') : t('Registrar pago')} icon="cash-check" onPress={() => setSheet({ kind: 'pay', id: open.id })} />
              )}
              <PaymentList payments={open.payments} onRemove={(p) => void run(() => debts.removePayment(userId, p.id), t('Pago eliminado. Tu saldo se corrigió.'))} />
              {open.closedOn === null ? (
                <Button label={t('Editar deuda')} icon="pencil-outline" kind="secondary" onPress={() => setSheet({ kind: 'form', id: open.id })} />
              ) : (
                <Button label={t('Volver a abrir')} icon="restore" kind="secondary" onPress={() => void run(() => debts.reopen(userId, open.id), t('Deuda abierta otra vez.'))} />
              )}
              {open.pendingCents > 0 && (
                <Button
                  label={lent ? t('No me va a pagar') : t('Ya no la debo')}
                  icon="close-circle-outline"
                  kind="ghost"
                  onPress={() => void run(() => debts.close(userId, open.id), t('Deuda cerrada. Tu saldo queda igual.'), () => debts.reopen(userId, open.id))}
                />
              )}
              <Button
                label={t('Eliminar deuda')}
                icon="trash-can-outline"
                kind="dangerSoft"
                onPress={() => void run(() => debts.remove(userId, open.id), t('Deuda eliminada'), () => debts.undoRemove(userId, open.id))}
              />
              <AppText variant="caption" muted>
                {t('Eliminarla deshace todo lo que movió en tu saldo. Úsalo solo si la anotaste por error.')}
              </AppText>
            </>
          )
        )}
      </Sheet>
    </Screen>
  );
};
