import { useState } from 'react';
import type { AccountView } from '@/app/features/accounts/application/accounts';
import { ACCOUNT_KINDS, ACCOUNT_NAME_MAX, type AccountKind, type Transfer } from '@/app/features/accounts/domain/account';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { newRequestId } from '@/app/shared/domain/request-id';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { Figure } from '@/app/shared/presentation/components/day-ring';
import { ErrorText, LoadError, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, Choice, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, IconButton, ListGroup, ListRow, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, longDate } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { AccountField, accountLabel, KIND_LOOK } from './account-field';

const AccountForm = ({ account, onDone, onRemove }: { account: AccountView | undefined; onDone: () => void; onRemove: () => void }) => {
  const userId = useUserId();
  const { accounts, budget } = useContainer();
  const setProfile = useAppStore((s) => s.setProfile);
  const invalidate = useAppStore((s) => s.invalidate);
  const [name, setName] = useState(account ? accountLabel(account.name) : '');
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? 'BILLETERA');
  const [cents, setCents] = useState<number | null>(null);
  const [fresh, setFresh] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const main = account?.id === null;
  return (
    <>
      {main && <AppText muted>{t('Es tu cuenta principal: aquí va todo lo que no asignes a otra')}</AppText>}
      <TextField icon="text-short" label={t('Nombre')} value={name} onChangeText={setName} maxLength={ACCOUNT_NAME_MAX} />
      {!main && <Choice options={ACCOUNT_KINDS.map((value) => ({ value, label: t(KIND_LOOK[value].label), icon: KIND_LOOK[value].icon }))} value={kind} onChange={setKind} />}
      {!account && (
        <>
          <CentsInput label={t('¿Cuánto hay en ella? (opcional)')} cents={cents} onCents={setCents} hint={fresh ? t('Se suma a tu saldo, sin contarlo como ingreso') : t('Sale de tu cuenta principal. Tu saldo total no cambia')} />
          <Card style={{ padding: 0 }}>
            <ToggleRow icon="cash-plus" title={t('No estaba en mi saldo')} detail={t('Es dinero que aún no habías anotado aquí')} value={fresh} onChange={setFresh} />
          </Card>
        </>
      )}
      <ErrorText text={error} />
      <SaveButton
        label={t('Guardar')}
        icon="check"
        save={async () => {
          setError(null);
          if (account) await accounts.edit(userId, account.id, { name, kind });
          else await accounts.create(userId, { name, kind, cents: cents ?? 0, counted: !fresh });
          // El saldo inicial y el nombre de la principal viven en el perfil.
          const profile = await budget.loadProfile(userId);
          if (profile) setProfile(profile);
          else invalidate();
        }}
        onSaved={onDone}
        onError={(e) => setError(describeError(e))}
      />
      {account && !main && <Button label={t('Eliminar cuenta')} kind="dangerGhost" onPress={onRemove} />}
    </>
  );
};

const TransferForm = ({ list, from, onDone }: { list: AccountView[]; from: number | null; onDone: () => void }) => {
  const userId = useUserId();
  const { accounts } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const [fromId, setFrom] = useState(from);
  const [toId, setTo] = useState<number | null>(list.find((a) => a.id !== from)?.id ?? null);
  const [cents, setCents] = useState<number | null>(null);
  const [requestId] = useState(newRequestId);
  const [error, setError] = useState<string | null>(null);
  const source = list.find((a) => a.id === fromId) ?? list[0];
  return (
    <>
      <AccountField
        title={t('Desde')}
        value={fromId}
        onChange={(id) => {
          // Elegir la misma en los dos lados las intercambia.
          if (id === toId) setTo(fromId);
          setFrom(id);
        }}
      />
      <AccountField title={t('Hacia')} value={toId} except={fromId} onChange={setTo} />
      <CentsInput label={t('Monto')} cents={cents} onCents={setCents} hint={t('Tienes {amount} en {name}', { amount: formatMoney(source.balanceCents), name: accountLabel(source.name) })} />
      <ErrorText text={error} />
      <SaveButton
        label={t('Transferir {amount}', { amount: formatMoney(cents ?? 0) })}
        savedLabel={t('Transferido')}
        icon="swap-horizontal"
        disabled={!cents}
        save={async () => {
          setError(null);
          await accounts.transfer(userId, fromId, toId, cents ?? 0, requestId);
          invalidate();
        }}
        onSaved={onDone}
        onError={(e) => setError(describeError(e))}
      />
    </>
  );
};

/** Dónde está el dinero: el saldo repartido en cuentas, y lo que pasa de una a otra. */
export const AccountsScreen = () => {
  const userId = useUserId();
  const today = useToday();
  const c = useTheme();
  const { accounts } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  /** `id` undefined: cuenta nueva. */
  const [sheet, setSheet] = useState<{ kind: 'form' | 'transfer'; id?: number | null } | null>(null);
  const { data, error, reload } = useAsync(async () => {
    const [list, transfers, names] = await Promise.all([accounts.list(userId), accounts.transfers(userId), accounts.names(userId)]);
    return { list, transfers, names };
  }, [userId]);
  const close = () => setSheet(null);
  const add = () => setSheet({ kind: 'form' });
  const run = async (action: () => Promise<unknown>, message: string, detail: string | undefined, undo: () => Promise<unknown>) => {
    close();
    try {
      await action();
      invalidate();
      showToast({ message, detail, tone: 'neutral', actionLabel: t('Deshacer'), onAction: () => undo().then(invalidate) });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };
  const open = sheet?.id === undefined ? undefined : data?.list.find((a) => a.id === sheet.id);
  const nameOf = (id: number | null) => accountLabel(data?.names.get(id) ?? '');
  const route = (x: Transfer) => t('De {from} a {to}', { from: nameOf(x.fromId), to: nameOf(x.toId) });
  const many = (data?.list.length ?? 0) > 1;
  return (
    <Screen header={<BackHeader title={t('Cuentas')} />} add={many ? { label: t('Agregar cuenta'), onPress: add } : undefined} edges={['top', 'bottom']}>
      {error ? (
        <LoadError text={t('No pudimos cargar tus cuentas.')} onRetry={reload} />
      ) : !data ? (
        <Skeleton parts={['figure', 'button', 'group']} />
      ) : (
        <>
          <Figure label={t('Saldo total')} text={formatMoney(data.list.reduce((sum, a) => sum + a.balanceCents, 0))} />
          {many && <Button label={t('Transferir')} icon="swap-horizontal" onPress={() => setSheet({ kind: 'transfer', id: null })} />}
          <ListGroup>
            {data.list.map((a) => (
              <ListRow key={a.id ?? 0} icon={KIND_LOOK[a.kind].icon} title={accountLabel(a.name)} value={formatMoney(a.balanceCents)} onPress={() => setSheet({ kind: 'form', id: a.id })} />
            ))}
          </ListGroup>
          {!many && (
            <>
              <AppText muted>{t('Separa tu saldo como lo tienes de verdad: tu banco, tu Yape, tu efectivo. Al registrar eliges de cuál sale.')}</AppText>
              <Button label={t('Agregar cuenta')} icon="plus" onPress={add} />
            </>
          )}
          {data.transfers.length > 0 && (
            <ListGroup title={t('Transferencias')}>
              {data.transfers.map((x) => (
                <ListRow
                  key={x.id}
                  title={route(x)}
                  detail={longDate(x.date, today, 'short')}
                  right={
                    <Row gap={0}>
                      <AppText variant="heading" money>
                        {formatMoney(x.amountCents)}
                      </AppText>
                      <IconButton
                        icon="trash-can-outline"
                        color={c.textMuted}
                        label={t('Eliminar la transferencia de {amount}', { amount: formatMoney(x.amountCents) })}
                        onPress={() => void run(() => accounts.removeTransfer(userId, x.id), t('Transferencia eliminada'), undefined, () => accounts.transfer(userId, x.fromId, x.toId, x.amountCents, newRequestId()))}
                      />
                    </Row>
                  }
                />
              ))}
            </ListGroup>
          )}
        </>
      )}
      <Sheet visible={sheet !== null} onClose={close} title={sheet?.kind === 'transfer' ? t('Transferir') : open ? accountLabel(open.name) : t('Nueva cuenta')}>
        {sheet?.kind === 'transfer' && data ? (
          <TransferForm list={data.list} from={null} onDone={close} />
        ) : (
          sheet && (
            <AccountForm
              key={String(sheet.id)}
              account={open}
              onDone={close}
              onRemove={() => {
                const id = open?.id;
                if (open && id != null) void run(() => accounts.remove(userId, id), t('{name} eliminada', { name: open.name }), t('{amount} volvieron a {name}', { amount: formatMoney(open.balanceCents), name: nameOf(null) }), () => accounts.undoRemove(userId, id));
              }}
            />
          )
        )}
      </Sheet>
    </Screen>
  );
};
