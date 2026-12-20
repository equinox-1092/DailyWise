import * as Haptics from 'expo-haptics';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { describeError } from '@/app/shared/presentation/format/error-messages';

/** "Hoy no gasté", con deshacer. Lo usan Inicio y Rachas. */
export const useNoSpend = () => {
  const userId = useUserId();
  const { streaks } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  return async () => {
    try {
      await streaks.confirmNoSpendToday(userId);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      invalidate();
      showToast({
        message: t('Hoy marcado sin gastos.'),
        actionLabel: t('Deshacer'),
        onAction: () => void streaks.undoConfirmToday(userId).then(invalidate),
      });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };
};
