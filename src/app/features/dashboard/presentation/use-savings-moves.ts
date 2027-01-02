import { useProfile, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { useRun } from './use-run';

/** Apartar y retirar, igual en Inicio y en Mi ahorro. `requestId`: uno por carga; repetir el toque no guarda dos veces. */
export const useSavingsMoves = (requestId: string, money: (cents: number) => string) => {
  const userId = useUserId();
  const profile = useProfile();
  const { savings } = useContainer();
  const { run, runWithUndo } = useRun();
  return {
    setAside: (cents: number, accountId: number | null = null) =>
      run(
        () => savings.setAside(userId, profile, cents, requestId, accountId),
        t('Apartaste {amount}.', { amount: money(cents) }),
        () => savings.undo(userId, profile, requestId),
      ),
    /** `toSpend`: lo apartado este mes no se vuelve a pedir. */
    withdraw: (cents: number, toSpend: boolean, accountId: number | null) =>
      runWithUndo(
        async () => {
          const key = `${requestId}-retiro`;
          const done = await savings.withdraw(userId, cents, key, toSpend ? profile : null, accountId);
          return toSpend ? done : { undo: () => savings.undo(userId, profile, key) };
        },
        t('Retiraste {amount}.', { amount: money(cents) }),
      ),
  };
};
