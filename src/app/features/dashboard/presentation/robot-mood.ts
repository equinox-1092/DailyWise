import type { HomeData } from '@/app/features/budget/application/budget';
import { t } from '@/app/shared/i18n';
import type { RobotMood } from '@/app/shared/presentation/components/robot';
import { formatMoney } from '@/app/shared/presentation/format/format';

type Home = Pick<HomeData, 'today' | 'status' | 'remainingCents' | 'limitedByMoney' | 'spentTodayCents' | 'tomorrowBudgetCents' | 'fromSurplusCents' | 'shortfallCents'> & {
  budget: Pick<HomeData['budget'], 'budgetCents'>;
  savings: Pick<HomeData['savings'], 'monthTargetCents' | 'setAsideThisMonthCents' | 'pendingNowCents'>;
};
export interface Reaction {
  mood: RobotMood;
  text: string;
  detail?: string;
}

/** Pasarse por más de la mitad del límite ya no es un descuido. */
const FAR_OVER = 0.5;
/** Desde este día del mes, llevar menos de la mitad del ahorro es ir atrasado. */
const LATE_DAY = 20;

/** Lo que siente el robot en Inicio y por qué: primero lo urgente, al final lo que va bien. */
export const homeReaction = (home: Home, { overdue, hasMovements, noSpendToday, firstMonth, money = formatMoney }: { overdue: number; hasMovements: boolean; noSpendToday: boolean; firstMonth: boolean; money?: (cents: number) => string }): Reaction => {
  const { budget, remainingCents, savings, status } = home;
  const tomorrow = home.tomorrowBudgetCents > 0 ? { detail: t('Mañana tendrás {amount}', { amount: money(home.tomorrowBudgetCents) }) } : {};
  if (status.reason === 'FALTA_DINERO')
    return { mood: 'desesperado', text: t('Te faltan {amount}', { amount: money(home.shortfallCents) }), detail: t('Revisa tus pagos y tu ahorro') };
  if (status.reason === 'SUPERO_PRESUPUESTO') {
    if (-remainingCents > budget.budgetCents * FAR_OVER) return { mood: 'desesperado', text: t('Mejor no gastes más hoy'), ...tomorrow };
    return { mood: 'triste', text: home.tomorrowBudgetCents > 0 ? t('Se arregla mañana') : t('Te pasaste un poco'), ...tomorrow };
  }
  if (budget.budgetCents === 0 && savings.pendingNowCents > 0) return { mood: 'duda', text: t('Lo que queda es para tu ahorro'), detail: t('Si lo necesitas, baja tu meta') };
  if (home.limitedByMoney && remainingCents === 0) return { mood: 'duda', text: t('Hoy ya no tienes dinero libre'), ...tomorrow };
  if (overdue > 0) return { mood: 'duda', text: t('Tienes pagos vencidos'), detail: t('Están abajo, en Por pagar') };
  if (status.reason === 'INNECESARIO_ALTO') return { mood: 'triste', text: t('Mucho gasto innecesario este mes'), ...tomorrow };
  if (status.reason === 'CERCA_DEL_LIMITE' && home.fromSurplusCents > 0) return { mood: 'tranquilo', text: t('Usaste parte de lo que te sobraba'), ...tomorrow };
  if (status.reason === 'CERCA_DEL_LIMITE') return { mood: 'duda', text: t('Ya casi llegas a tu límite'), ...tomorrow };
  if (!hasMovements) return { mood: 'saluda', text: t('Tu primer gasto'), detail: t('Solo escribe el monto y guarda') };
  const target = savings.monthTargetCents;
  const saved = savings.setAsideThisMonthCents;
  // Quien empezó este mes no tuvo el mes entero para ahorrar: no va atrasado.
  if (!firstMonth && target > 0 && saved < target / 2 && Number(home.today.slice(8, 10)) >= LATE_DAY)
    return { mood: 'triste', text: t('Tu ahorro va atrasado'), detail: t('Faltan {amount} este mes', { amount: money(target - saved) }) };
  if (status.reason === 'INNECESARIO_MODERADO') return { mood: 'duda', text: t('Cuida los gastos innecesarios'), ...tomorrow };
  if (target > 0 && saved >= target) return { mood: 'celebra', text: t('Cumpliste tu ahorro del mes'), ...tomorrow };
  if (noSpendToday) return { mood: 'feliz', text: t('Hoy no gastaste nada'), ...tomorrow };
  if (home.spentTodayCents === 0) return { mood: 'dormido', text: t('Todo quieto por hoy'), ...tomorrow };
  return { mood: 'feliz', text: t('Vas bien'), ...tomorrow };
};
