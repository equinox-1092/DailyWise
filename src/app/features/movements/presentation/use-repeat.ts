import { useCallback } from 'react';
import { type Movement, titleOf } from '@/app/features/movements/domain/movement';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney } from '@/app/shared/presentation/format/format';

/** Registra otra vez un movimiento, con fecha de hoy, y ofrece deshacerlo. Devuelve si se pudo. */
export const useRepeat = () => {
  const userId = useUserId();
  const { movements } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  return useCallback(
    async (id: Movement['id'], requestId: string): Promise<boolean> => {
      try {
        const created = await movements.repeat(userId, id, requestId);
        invalidate();
        showToast({
          message: t('Registrado otra vez, hoy'),
          detail: [formatMoney(created.amountCents), titleOf(created)].filter(Boolean).join(', '),
          actionLabel: t('Deshacer'),
          onAction: () => movements.remove(userId, created.id).then(invalidate),
        });
        return true;
      } catch (e) {
        showToast({ message: describeError(e), tone: 'bad' });
        return false;
      }
    },
    [invalidate, movements, showToast, userId],
  );
};
