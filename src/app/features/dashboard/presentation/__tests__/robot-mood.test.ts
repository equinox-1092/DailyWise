import type { StatusReason } from '@/app/features/budget/domain/traffic-light';
import { homeReaction } from '../robot-mood';

jest.mock('@/app/shared/presentation/components/robot', () => ({}));

const calm = { overdue: 0, hasMovements: true, noSpendToday: false, firstMonth: false };
const home = (reason: StatusReason, over: { remaining?: number; spent?: number; target?: number; saved?: number; today?: string; tomorrow?: number; limited?: boolean } = {}) => ({
  today: over.today ?? '2026-12-05',
  status: { reason, light: 'VERDE' as const },
  remainingCents: over.remaining ?? 3000,
  limitedByMoney: over.limited ?? false,
  spentTodayCents: over.spent ?? 1000,
  tomorrowBudgetCents: over.tomorrow ?? 4500,
  fromSurplusCents: 0,
  budget: { budgetCents: 4000 },
  shortfallCents: 12000,
  savings: { monthTargetCents: over.target ?? 0, setAsideThisMonthCents: over.saved ?? 0, pendingNowCents: 0 },
});

it('avisa si ya apartó o prestó todo lo que tenía', () => {
  expect(homeReaction(home('VAS_BIEN', { remaining: 0, limited: true }), calm)).toMatchObject({ mood: 'duda', text: 'Hoy ya no tienes dinero libre' });
});

it('se desespera si falta dinero o si te pasas por mucho', () => {
  expect(homeReaction(home('FALTA_DINERO'), calm)).toMatchObject({ mood: 'desesperado', text: expect.stringContaining('120.00') });
  expect(homeReaction(home('SUPERO_PRESUPUESTO', { remaining: -2001 }), calm).mood).toBe('desesperado');
});

it('se entristece si te pasas un poco o el ahorro va atrasado', () => {
  expect(homeReaction(home('SUPERO_PRESUPUESTO', { remaining: -2000 }), calm).mood).toBe('triste');
  expect(homeReaction(home('VAS_BIEN', { target: 10000, saved: 4999, today: '2026-12-20' }), calm).mood).toBe('triste');
  expect(homeReaction(home('VAS_BIEN', { target: 10000, saved: 4999, today: '2026-12-19' }), calm).mood).toBe('feliz');
  expect(homeReaction(home('VAS_BIEN', { target: 10000, saved: 0, today: '2026-12-26' }), { ...calm, firstMonth: true }).mood).toBe('feliz');
});

it('dice lo de mañana, y no promete nada si mañana tampoco hay', () => {
  expect(homeReaction(home('VAS_BIEN'), calm).detail).toContain('45.00');
  const none = homeReaction(home('SUPERO_PRESUPUESTO', { remaining: -100, tomorrow: 0 }), calm);
  expect(none).toEqual({ mood: 'triste', text: 'Te pasaste un poco' });
});

it('lo urgente va antes que la celebración', () => {
  expect(homeReaction(home('VAS_BIEN', { target: 10000, saved: 10000 }), calm).mood).toBe('celebra');
  expect(homeReaction(home('VAS_BIEN', { target: 10000, saved: 10000 }), { ...calm, overdue: 1 }).mood).toBe('duda');
  expect(homeReaction(home('CERCA_DEL_LIMITE', { target: 10000, saved: 10000 }), calm).mood).toBe('duda');
});

it('saluda al empezar, duerme sin gastos y se alegra si confirmas que no gastaste', () => {
  expect(homeReaction(home('VAS_BIEN', { target: 10000, today: '2026-12-26' }), { ...calm, hasMovements: false }).mood).toBe('saluda');
  expect(homeReaction(home('VAS_BIEN', { spent: 0 }), calm).mood).toBe('dormido');
  expect(homeReaction(home('VAS_BIEN', { spent: 0 }), { ...calm, noSpendToday: true }).mood).toBe('feliz');
});

it('si lo libre es todo para el ahorro, dice por qué el día está en 0', () => {
  const saving = { ...home('VAS_BIEN'), budget: { budgetCents: 0 }, savings: { monthTargetCents: 30_000, setAsideThisMonthCents: 0, pendingNowCents: 10_000 } };
  expect(homeReaction(saving, calm).text).toBe('Lo que queda es para tu ahorro');
});
