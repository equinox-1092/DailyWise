import * as Haptics from 'expo-haptics';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import type { LocalDate } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { daysText } from '@/app/shared/presentation/format/format';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';

/** "Hoy no gasté", o ayer si se pasa su fecha. Con deshacer. */
export const useNoSpend = () => {
  const userId = useUserId();
  const { budget, streaks } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  return async (yesterday: LocalDate | null = null) => {
    try {
      const { profile } = useAppStore.getState();
      const date = yesterday ?? budget.today();
      let detail: string | undefined;
      if (yesterday && profile) {
        await streaks.confirmNoSpendYesterday(userId, profile, yesterday);
        // La racha sube ahora mismo: se dice aquí, y no con otro aviso que taparía "Deshacer".
        const { current } = await streaks.summary(userId, profile);
        setPrefs({ streakSeen: { ...usePrefs.getState().streakSeen, [userId]: current } });
        detail = t('Tu racha: {days}', { days: daysText(current) });
      } else await streaks.confirmNoSpendToday(userId);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      invalidate();
      showToast({
        message: yesterday ? t('Ayer marcado sin gastos.') : t('Hoy marcado sin gastos.'),
        detail,
        actionLabel: t('Deshacer'),
        onAction: () => streaks.undoConfirm(userId, date).then(invalidate),
      });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };
};
