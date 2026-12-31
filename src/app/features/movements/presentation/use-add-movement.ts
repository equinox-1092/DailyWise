import type { Category } from '@/app/features/categories/domain/category';
import type { MovementDraft } from '@/app/features/movements/domain/movement';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useContainer, useToday } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { savedExpenseToast } from './saved-expense-toast';

/** Guarda un movimiento nuevo y avisa cómo quedó, con "Deshacer". Lanza si la validación falla. */
export const useAddMovement = () => {
  const userId = useUserId();
  const profile = useProfile();
  const today = useToday();
  const { budget, movements } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);

  /** Cómo quedó el día. Si no se puede calcular, el aviso sale sin ese dato: el gasto ya está guardado. */
  const afterExpense = (draft: MovementDraft, cents: number) =>
    draft.date === today ? budget.afterExpense(userId, profile, draft.categoryId, cents).catch(() => null) : Promise.resolve(null);
  /** El sueldo ya cuenta hoy; cualquier otro ingreso, desde mañana. */
  const countsToday = async (draft: MovementDraft) => draft.date === today && (await budget.home(userId, profile).catch(() => null))?.budget.salaryCents !== 0;

  return async (draft: MovementDraft, requestId: string, categories: readonly Category[]): Promise<void> => {
    const created = await movements.add(userId, draft, requestId);
    const cents = created.amountCents;
    const old = draft.date < profile.openingDate;
    const amount = formatMoney(cents);
    const incomeDetail = old
      ? t('Ya estaba en tu saldo inicial: no lo cambia')
      : draft.type === 'INGRESO' && (await countsToday(draft))
        ? t('+ {amount}. Cuenta desde hoy.', { amount })
        : t('+ {amount}. Cuenta desde mañana.', { amount });
    showToast({
      ...(draft.type === 'INGRESO'
        ? { message: t('Ingreso registrado'), detail: incomeDetail, tone: 'primary' as const }
        : { ...savedExpenseToast(cents, categories.find((x) => x.id === draft.categoryId), await afterExpense(draft, cents)), ...(old && { detail: t('Ya estaba en tu saldo inicial: no lo cambia') }) }),
      actionLabel: t('Deshacer'),
      onAction: () => movements.remove(userId, created.id).then(invalidate),
    });
  };
};
