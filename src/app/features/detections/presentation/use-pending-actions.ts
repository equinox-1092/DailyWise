import { router } from 'expo-router';
import type { PendingItem } from '@/app/features/detections/application/detections';
import type { PendingDraft } from '@/app/features/detections/domain/pending-movement';
import { savedExpenseToast } from '@/app/features/movements/presentation/saved-expense-toast';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney } from '@/app/shared/presentation/format/format';

export const openPending = (id: number) => router.push({ pathname: '/completar', params: { id: String(id) } });

/** Confirmar y descartar, con su aviso y "Deshacer". */
export const usePendingActions = () => {
  const userId = useUserId();
  const { categoryCatalog, detections, savings } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);

  /** Lanza si la validación falla: quien la llama muestra el motivo junto al campo. */
  const confirm = async (id: number, draft: PendingDraft) => {
    const { movement, undo } = await detections.confirm(userId, id, draft);
    const category = (await categoryCatalog.listCategories(userId)).find((c) => c.id === movement.categoryId);
    const amount = formatMoney(movement.amountCents);
    const saved = movement.type === 'INGRESO' ? await savings.savedFrom(userId, movement.id).catch(() => 0) : 0;
    invalidate();
    showToast({
      ...(movement.type === 'INGRESO'
        ? { message: t('Ingreso registrado'), detail: saved > 0 ? t('+ {amount}. Apartamos {saved}.', { amount, saved: formatMoney(saved) }) : t('+ {amount}. Cuenta desde hoy.', { amount }), tone: 'primary' as const }
        : savedExpenseToast(movement.amountCents, category, null)),
      actionLabel: t('Deshacer'),
      onAction: () => undo().then(invalidate),
    });
  };

  const discard = async (ids: readonly number[]): Promise<boolean> => {
    try {
      const { undo } = await detections.discard(userId, ids);
      invalidate();
      showToast({
        message: ids.length === 1 ? t('Pendiente descartado') : t('{n} pendientes descartados', { n: ids.length }),
        tone: 'neutral',
        actionLabel: t('Deshacer'),
        onAction: () => undo().then(invalidate),
      });
      return true;
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
      return false;
    }
  };

  /** Confirma con lo sugerido. Si hay un movimiento parecido, abre la hoja para que el usuario decida. */
  const quickConfirm = async ({ pending, draft }: PendingItem) => {
    try {
      if (await detections.similar(userId, draft)) return openPending(pending.id);
      await confirm(pending.id, draft);
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };

  return { confirm, discard, quickConfirm };
};
