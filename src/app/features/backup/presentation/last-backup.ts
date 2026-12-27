import { useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { diffDays, limaToday } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { agoLabel } from '@/app/shared/presentation/format/format';
import { usePrefs } from '@/app/shared/presentation/prefs';

/** Desde cuántos días se recomienda hacer otro respaldo. */
const STALE_DAYS = 7;

export const useLastBackup = (): { text: string; stale: boolean; days: number | null } => {
  const userId = useUserId();
  const { budget } = useContainer();
  const at = usePrefs((p) => p.lastBackup[userId]);
  if (!at) return { text: t('Aún no has creado ninguno'), stale: true, days: null };
  const days = diffDays(limaToday(at), budget.today());
  return { text: agoLabel(days), stale: days >= STALE_DAYS, days };
};
