import { useState } from 'react';
import type { SavingsStatus } from '@/app/features/budget/application/budget';
import { AccountField } from '@/app/features/accounts/presentation/account-field';
import { useProfile } from '@/app/main/session/app-store';
import { t } from '@/app/shared/i18n';
import { AmountSheet } from '@/app/shared/presentation/components/amount-sheet';
import { Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button } from '@/app/shared/presentation/components/primitives';

/** Cuánto retirar y, si toca lo apartado este mes, si se vuelve a reservar. */
export const WithdrawSheets = ({ savings: v, open, onClose, onWithdraw }: { savings: SavingsStatus; open: boolean; onClose: () => void; onWithdraw: (cents: number, toSpend: boolean, accountId: number | null) => Promise<unknown> }) => {
  const [asking, setAsking] = useState<number | null>(null);
  const [account, setAccount] = useState<number | null>(null);
  // Si el ahorro se aparta solo, volver a reservar lo retirado lo apartaría otra vez: no se pregunta.
  const auto = useProfile().savingsPlan?.kind !== 'MANUAL';
  const answer = (toSpend: boolean) => {
    if (asking !== null) void onWithdraw(asking, toSpend, account);
    setAsking(null);
  };
  return (
    <>
      <AmountSheet
        visible={open}
        title={t('¿Cuánto quieres retirar?')}
        value={null}
        max={v.generalCents}
        extra={<AccountField title={t('Vuelve a')} value={account} onChange={setAccount} />}
        onClose={onClose}
        onPick={(cents) => {
          onClose();
          if (!auto && v.monthTargetCents > 0 && cents > v.olderCents) setAsking(cents);
          else void onWithdraw(cents, auto, account);
        }}
      />
      <Sheet visible={asking !== null} title={t('¿Lo vas a gastar?')} onClose={() => setAsking(null)}>
        <AppText muted>{t('Es parte del ahorro de este mes. Si lo gastas, no te lo volvemos a pedir este mes')}</AppText>
        <Button label={t('Sí, lo voy a gastar')} onPress={() => answer(true)} />
        <Button kind="secondary" label={t('No, sigue reservándolo')} onPress={() => answer(false)} />
      </Sheet>
    </>
  );
};
