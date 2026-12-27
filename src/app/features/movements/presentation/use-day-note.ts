import { installmentCents } from '@/app/features/cards/domain/credit-card';
import type { MovementDraft } from '@/app/features/movements/domain/movement';
import { useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { formatMoney } from '@/app/shared/presentation/format/format';

/** Bajo el monto, mientras se escribe: cómo quedaría el día. `over`: se pasaría. */
export const useDayNote = ({ type, amountCents, date, cardId, installments = 1 }: Pick<MovementDraft, 'type' | 'amountCents' | 'date' | 'cardId' | 'installments'>): { text: string; over: boolean } => {
  const userId = useUserId();
  const profile = useProfile();
  const today = useToday();
  const { budget } = useContainer();
  const home = useAsync(() => budget.home(userId, profile), [budget, userId, profile]).data;
  if (type === 'INGRESO') return { text: t('Cuenta desde mañana'), over: false };
  const parts = cardId != null && installments > 1 && amountCents >= installments ? installments : 1;
  if (!home || date !== today) return { text: '', over: false };
  const left = home.remainingCents - (parts > 1 ? installmentCents(amountCents, parts, 1) : amountCents);
  if (left < 0) return { text: t('Te pasarías por {amount}', { amount: formatMoney(-left) }), over: true };
  return { text: parts > 1 ? t('Hoy cuenta solo la primera cuota') : t('Te quedarían {amount}', { amount: formatMoney(left) }), over: false };
};
