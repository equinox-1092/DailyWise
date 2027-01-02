import { useState } from 'react';
import { type AccountView, MAIN_NAME } from '@/app/features/accounts/application/accounts';
import type { AccountKind } from '@/app/features/accounts/domain/account';
import { useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { msg, t } from '@/app/shared/i18n';
import { Sheet } from '@/app/shared/presentation/components/feedback';
import { type IconName, ListGroup, ListRow } from '@/app/shared/presentation/components/primitives';
import { formatMoney } from '@/app/shared/presentation/format/format';

export const KIND_LOOK: Record<AccountKind, { label: string; icon: IconName }> = {
  BANCO: { label: msg('Banco'), icon: 'bank-outline' },
  BILLETERA: { label: msg('Billetera'), icon: 'cellphone' },
  EFECTIVO: { label: msg('Efectivo'), icon: 'cash' },
  AHORRO: { label: msg('Ahorro'), icon: 'piggy-bank-outline' },
};

/** La principal sin nombre propio se dice en el idioma de la app. */
export const accountLabel = (name: string): string => (name === MAIN_NAME ? t('Principal') : name);

/** Vacía mientras carga. */
export const useAccounts = (): AccountView[] => {
  const userId = useUserId();
  const { accounts } = useContainer();
  return useAsync(() => accounts.list(userId), [userId]).data ?? [];
};

/** De qué cuenta sale o a cuál entra. Con una sola cuenta no hay nada que elegir y no se muestra. `row`: dentro de una lista con iconos en círculo. */
export const AccountField = ({ title, value, onChange, row, except }: { title: string; value: number | null; onChange: (id: number | null) => void; row?: boolean; /** La que ya se eligió en el otro lado. */ except?: number | null }) => {
  const list = useAccounts();
  const [open, setOpen] = useState(false);
  if (list.length < 2) return null;
  const chosen = list.find((a) => a.id === value) ?? list[0];
  const field = <ListRow filled={row ? true : undefined} icon={KIND_LOOK[chosen.kind].icon} title={title} value={accountLabel(chosen.name)} onPress={() => setOpen(true)} />;
  return (
    <>
      {row ? field : <ListGroup>{field}</ListGroup>}
      <Sheet visible={open} title={title} onClose={() => setOpen(false)}>
        <ListGroup>
          {list
            .filter((a) => except === undefined || a.id !== except)
            .map((a) => (
              <ListRow
                key={a.id ?? 0}
                icon={KIND_LOOK[a.kind].icon}
                title={accountLabel(a.name)}
                detail={formatMoney(a.balanceCents)}
                checked={a.id === chosen.id}
                arrow={false}
                onPress={() => {
                  onChange(a.id);
                  setOpen(false);
                }}
              />
            ))}
        </ListGroup>
      </Sheet>
    </>
  );
};
