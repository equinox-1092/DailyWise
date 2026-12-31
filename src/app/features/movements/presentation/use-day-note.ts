import { installmentCents } from '@/app/features/cards/domain/credit-card';
import type { MovementDraft } from '@/app/features/movements/domain/movement';
import { useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { formatMoney } from '@/app/shared/presentation/format/format';

/** Bajo el monto, mientras se escribe: cómo quedaría el día. `over`: se pasaría. */
export const useDayNote = ({ type, amountCents, date, cardId, installments = 1, isSalary }: Pick<MovementDraft, 'type' | 'amountCents' | 'date' | 'cardId' | 'installments' | 'isSalary'>): { text: string; over: boolean; salary?: { likely: boolean } } => {
  const userId = useUserId();
  const profile = useProfile();
  const today = useToday();
  const { budget } = useContainer();
  const home = useAsync(() => budget.home(userId, profile), [budget, userId, profile]).data;
  // Lo de antes de empezar ya estaba en el saldo que escribió al configurar.
  if (date < profile.openingDate) return { text: t('Ya estaba en tu saldo inicial: no lo cambia'), over: false };
  const parts = cardId != null && installments > 1 && amountCents >= installments ? installments : 1;
  if (type === 'INGRESO') {
    const expected = date === today && home?.salaryFromCents != null;
    const enough = expected && amountCents >= (home.salaryFromCents ?? 0);
    // Con sueldo fijo, un ingreso grande cerca del cobro puede ser otra cosa: se pregunta.
    const pay = profile.fixedIncome?.amountCents;
    const salary = pay !== undefined && enough ? { likely: amountCents * 4 >= pay * 3 } : undefined;
    const counts = salary ? (isSalary ?? salary.likely) : enough;
    return { text: counts ? t('Cuenta desde hoy') : t('Cuenta desde mañana'), over: false, salary };
  }
  if (!home || date !== today) return { text: '', over: false };
  const left = home.remainingCents - (parts > 1 ? installmentCents(amountCents, parts) : amountCents);
  if (left < 0 && home.remainingCents >= 0 && -left <= home.surplusCents) return { text: t('Sale de lo que te sobra'), over: false };
  if (left < 0) return { text: t('Te pasarías por {amount}', { amount: formatMoney(-left) }), over: true };
  return { text: parts > 1 ? t('Hoy cuenta solo la primera cuota') : t('Te quedarían {amount}', { amount: formatMoney(left) }), over: false };
};
