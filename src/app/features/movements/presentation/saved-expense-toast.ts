import type { Category } from '@/app/features/categories/domain/category';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import { t } from '@/app/shared/i18n';
import { formatMoney } from '@/app/shared/presentation/format/format';

/** Qué decir tras guardar un gasto de hoy: si deja el día o la categoría en rojo, eso va primero. */
export const savedExpenseToast = (
  cents: number,
  category: Pick<Category, 'name'> | undefined,
  after: { remainingCents: number; nearLimit: boolean; overCategory: boolean; fromSurplusCents: number } | null,
): { message: string; detail: string; tone: 'good' | 'warn' } => {
  const amount = formatMoney(cents);
  const name = category ? categoryLabel(category.name) : '';
  if (after) {
    const { remainingCents, nearLimit, overCategory, fromSurplusCents } = after;
    if (remainingCents < 0) {
      return {
        tone: 'warn',
        message: t('Te pasaste del límite de hoy'),
        detail: t('Gasto de {amount} guardado. Te pasaste por {over}.', { amount, over: formatMoney(-remainingCents) }),
      };
    }
    if (overCategory) {
      return { tone: 'warn', message: t('Superaste el presupuesto de {name}', { name }), detail: t('Gasto de {amount} guardado.', { amount }) };
    }
    if (fromSurplusCents > 0) return { tone: 'good', message: t('Gasto guardado'), detail: t('{amount}, de lo que te sobraba', { amount }) };
    if (nearLimit) {
      return {
        tone: 'warn',
        message: t('Cerca del límite de hoy'),
        detail: t('Gasto de {amount} guardado. Te quedan {left}.', { amount, left: formatMoney(remainingCents) }),
      };
    }
  }
  return { tone: 'good', message: t('Gasto guardado'), detail: [amount, name].filter(Boolean).join(', ') };
};
