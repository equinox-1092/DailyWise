import type { FinancialProfile, PaySchedule } from '@/app/features/budget/domain/financial-profile';

export const fixedProfile = (schedule: Partial<PaySchedule> = {}, overrides: Partial<FinancialProfile> = {}): FinancialProfile => ({
  incomeType: 'FIJO',
  expenseStyle: 'FIJOS',
  fixedIncome: {
    amountCents: 300_000,
    schedule: { frequency: 'MENSUAL', payDays: [30], anchorDate: '2026-12-30', ...schedule },
  },
  variableIncome: null,
  savings: { mode: 'PORCENTAJE', value: 1_000 },
  cushionCents: 5_000,
  openingBalanceCents: 0,
  openingDate: '2026-12-01',
  ...overrides,
});

export const variableProfile = (
  nextEstimatedDate: string | null,
  overrides: Partial<FinancialProfile> = {},
): FinancialProfile => ({
  incomeType: 'VARIABLE',
  expenseStyle: 'FLUCTUANTES',
  fixedIncome: null,
  variableIncome: { nextEstimatedDate, referenceMonthlyCents: null },
  savings: { mode: 'PORCENTAJE', value: 1_500 },
  cushionCents: 15_000,
  openingBalanceCents: 0,
  openingDate: '2026-12-01',
  ...overrides,
});
