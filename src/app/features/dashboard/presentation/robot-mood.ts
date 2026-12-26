import type { HomeData } from '@/app/features/budget/application/budget';
import { t } from '@/app/shared/i18n';
import type { RobotMood } from '@/app/shared/presentation/components/robot';
import { formatMoney } from '@/app/shared/presentation/format/format';

type Home = Pick<HomeData, 'today' | 'status' | 'remainingCents' | 'spentTodayCents'> & {
  budget: Pick<HomeData['budget'], 'budgetCents' | 'shortfallCents'>;
  savings: Pick<HomeData['savings'], 'monthTargetCents' | 'setAsideThisMonthCents'>;
};
export interface Reaction {
  mood: RobotMood;
  text: string;
}

/** Pasarse por más de la mitad del límite ya no es un descuido. */
const FAR_OVER = 0.5;
/** Desde este día del mes, llevar menos de la mitad del ahorro es ir atrasado. */
const LATE_DAY = 20;

/** Lo que siente el robot en Inicio y por qué: primero lo urgente, al final lo que va bien. */
export const homeReaction = (home: Home, { overdue, hasMovements, noSpendToday, firstMonth }: { overdue: number; hasMovements: boolean; noSpendToday: boolean; firstMonth: boolean }): Reaction => {
  const { budget, remainingCents, savings, status } = home;
  if (status.reason === 'FALTA_DINERO')
    return { mood: 'desesperado', text: t('Te faltan {amount} para tus compromisos', { amount: formatMoney(budget.shortfallCents) }) };
  if (status.reason === 'SUPERO_PRESUPUESTO')
    return -remainingCents > budget.budgetCents * FAR_OVER
      ? { mood: 'desesperado', text: t('Te pasaste por mucho. Mejor no gastes más hoy.') }
      : { mood: 'triste', text: t('Te pasaste del límite de hoy') };
  if (overdue > 0) return { mood: 'duda', text: t('Tienes pagos vencidos. Revísalos abajo.') };
  if (status.reason === 'INNECESARIO_ALTO') return { mood: 'triste', text: t('Mucho gasto innecesario este mes') };
  if (status.reason === 'CERCA_DEL_LIMITE') return { mood: 'duda', text: t('Cerca del límite de hoy') };
  if (!hasMovements) return { mood: 'saluda', text: t('Hola. Registra un gasto y te digo cómo vas.') };
  const target = savings.monthTargetCents;
  const saved = savings.setAsideThisMonthCents;
  // Quien empezó este mes no tuvo el mes entero para ahorrar: no va atrasado.
  if (!firstMonth && target > 0 && saved < target / 2 && Number(home.today.slice(8, 10)) >= LATE_DAY)
    return { mood: 'triste', text: t('Tu ahorro del mes va atrasado: faltan {amount}', { amount: formatMoney(target - saved) }) };
  if (status.reason === 'INNECESARIO_MODERADO') return { mood: 'duda', text: t('Cuida los gastos innecesarios') };
  if (target > 0 && saved >= target) return { mood: 'celebra', text: t('Cumpliste tu ahorro del mes') };
  if (noSpendToday) return { mood: 'feliz', text: t('Hoy no gastaste nada. Bien hecho.') };
  if (home.spentTodayCents === 0) return { mood: 'dormido', text: t('Todo quieto por hoy') };
  return { mood: 'feliz', text: t('Vas bien. Sigues dentro del límite.') };
};
