import type { Category } from '@/app/features/categories/domain/category';
import type { MovementDraft } from '@/app/features/movements/domain/movement';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useContainer, useToday } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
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
  const afterExpense = async (draft: MovementDraft) => {
    if (draft.date !== today) return null;
    try {
      const [home, month] = await Promise.all([budget.home(userId, profile), movements.monthTotals(userId, monthOf(today))]);
      return {
        remainingCents: home.remainingCents,
        nearLimit: home.status.reason === 'CERCA_DEL_LIMITE',
        categorySpentCents: month.byCategory.find((x) => x.categoryId === draft.categoryId)?.spentCents ?? 0,
      };
    } catch {
      return null;
    }
  };

  return async (draft: MovementDraft, requestId: string, categories: readonly Category[]): Promise<void> => {
    const created = await movements.add(userId, draft, requestId);
    const cents = created.amountCents;
    showToast({
      ...(draft.type === 'INGRESO'
        ? { message: t('Ingreso registrado'), detail: t('+ {amount}. Cuenta desde mañana.', { amount: formatMoney(cents) }), tone: 'primary' as const }
        : savedExpenseToast(cents, categories.find((x) => x.id === draft.categoryId), await afterExpense(draft))),
      actionLabel: t('Deshacer'),
      onAction: () => movements.remove(userId, created.id).then(invalidate),
    });
  };
};
