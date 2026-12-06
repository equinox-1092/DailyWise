import { isValidLocalDate, type LocalDate } from '@/app/shared/domain/calendar';
import type { ExpenseStyle, IncomeType, PayFrequency, SavingsMode } from '@/app/features/budget/domain/financial-profile';
import type { DomainErrorCode } from '@/app/shared/domain/errors';
import { type Cents, isValidAmount, MAX_AMOUNT_CENTS } from '@/app/shared/domain/money';

export interface DraftFixedPayment {
  name: string;
  amountCents: Cents;
  dueDay: number;
  categoryName: string;
  paidThisPeriod: boolean;
}

/** Respuestas parciales de la configuración inicial. Se guarda tal cual para poder retomarla. */
export interface SetupDraft {
  incomeType?: IncomeType;
  expenseStyle?: ExpenseStyle;
  fixedIncome?: {
    amountCents?: Cents;
    frequency?: PayFrequency;
    payDays?: number[];
    /** Próxima fecha de cobro; ancla del calendario de cobro. */
    nextPayDate?: LocalDate;
  };
  variableIncome?: {
    availableCents?: Cents;
    nextEstimatedDate?: LocalDate | null;
    referenceMonthlyCents?: Cents | null;
    savingsPercent?: number;
  };
  fixedPayments?: DraftFixedPayment[];
  categoryEstimates?: Record<string, Cents>;
  cushionCents?: Cents;
  /** Solo ingreso fijo: con ingreso variable el "dinero disponible hoy" ya es el saldo. */
  openingBalanceCents?: Cents;
  savings?: { mode: SavingsMode; value: number };
}

export type SetupStep =
  | 'TIPO_INGRESO'
  | 'TIPO_GASTO'
  | 'INGRESO_FIJO'
  | 'INGRESO_VARIABLE'
  | 'PAGOS_FIJOS'
  | 'ESTIMADOS'
  | 'COLCHON'
  | 'SALDO'
  | 'META'
  | 'RESUMEN';

/**
 * Pasos según las 4 combinaciones. No se repiten preguntas:
 * con ingreso variable, "dinero disponible hoy" es el saldo y el % de ahorro ya se pidió.
 */
export const setupSteps = (draft: SetupDraft): SetupStep[] => {
  const steps: SetupStep[] = ['TIPO_INGRESO', 'TIPO_GASTO'];
  steps.push(draft.incomeType === 'VARIABLE' ? 'INGRESO_VARIABLE' : 'INGRESO_FIJO');
  if (draft.expenseStyle === 'FLUCTUANTES') steps.push('ESTIMADOS', 'PAGOS_FIJOS');
  else steps.push('PAGOS_FIJOS', 'COLCHON');
  if (draft.incomeType !== 'VARIABLE') steps.push('SALDO', 'META');
  steps.push('RESUMEN');
  return steps;
};

/**
 * Cambiar el perfil después: no se vuelve a pedir el saldo (ya se conoce),
 * y los pagos fijos y presupuestos por categoría tienen su propia pantalla.
 */
export const profileEditSteps = (draft: SetupDraft): SetupStep[] => {
  const steps: SetupStep[] = ['TIPO_INGRESO', 'TIPO_GASTO'];
  steps.push(draft.incomeType === 'VARIABLE' ? 'INGRESO_VARIABLE' : 'INGRESO_FIJO', 'COLCHON');
  if (draft.incomeType !== 'VARIABLE') steps.push('META');
  steps.push('RESUMEN');
  return steps;
};

export type StepErrors =Partial<Record<string, DomainErrorCode>>;

const amountError = (value: Cents | undefined | null): DomainErrorCode | undefined =>
  value === undefined || value === null || !isValidAmount(value) ? 'MONTO_INVALIDO' : undefined;

const nonNegativeError = (value: Cents | undefined): DomainErrorCode | undefined =>
  value === undefined || !Number.isSafeInteger(value) || value < 0 || value > MAX_AMOUNT_CENTS
    ? 'MONTO_INVALIDO'
    : undefined;

const percentError = (bp: number | undefined): DomainErrorCode | undefined =>
  bp === undefined || !Number.isInteger(bp) || bp < 0 || bp > 9_000 ? 'PORCENTAJE_INVALIDO' : undefined;

const validDay = (d: number): boolean => Number.isInteger(d) && d >= 1 && d <= 31;

const clean = (errors: StepErrors): StepErrors =>
  Object.fromEntries(Object.entries(errors).filter(([, v]) => v !== undefined));

const validateFixedIncome = (draft: SetupDraft, today: LocalDate): StepErrors => {
  const f = draft.fixedIncome ?? {};
  const expectedDays = f.frequency === 'QUINCENAL' ? 2 : f.frequency === 'MENSUAL' ? 1 : 0;
  const days = f.payDays ?? [];
  return clean({
    monto: amountError(f.amountCents),
    frecuencia: f.frequency ? undefined : 'DIA_INVALIDO',
    diasCobro:
      f.frequency && f.frequency !== 'SEMANAL' && (days.length !== expectedDays || !days.every(validDay))
        ? 'DIA_INVALIDO'
        : undefined,
    proximoCobro:
      !f.nextPayDate || !isValidLocalDate(f.nextPayDate) || f.nextPayDate < today ? 'FECHA_INVALIDA' : undefined,
  });
};

const validateVariableIncome = (draft: SetupDraft, today: LocalDate): StepErrors => {
  const v = draft.variableIncome ?? {};
  const estimated = v.nextEstimatedDate;
  return clean({
    disponible: nonNegativeError(v.availableCents),
    proximoCobro:
      estimated && (!isValidLocalDate(estimated) || estimated <= today) ? 'FECHA_INVALIDA' : undefined,
    promedio: v.referenceMonthlyCents == null ? undefined : amountError(v.referenceMonthlyCents),
    ahorro: percentError(v.savingsPercent),
  });
};

const validatePayments = (draft: SetupDraft): StepErrors => {
  const errors: StepErrors = {};
  (draft.fixedPayments ?? []).forEach((p, i) => {
    if (!p.name.trim()) errors[`pago.${i}.nombre`] = 'NOMBRE_REQUERIDO';
    if (!isValidAmount(p.amountCents)) errors[`pago.${i}.monto`] = 'MONTO_INVALIDO';
    if (!validDay(p.dueDay)) errors[`pago.${i}.vencimiento`] = 'DIA_INVALIDO';
  });
  return errors;
};

const validateSavings = (draft: SetupDraft): StepErrors => {
  const s = draft.savings;
  if (!s) return { meta: 'PORCENTAJE_INVALIDO' };
  if (s.mode === 'PORCENTAJE') return clean({ meta: percentError(s.value) });
  return clean({ meta: nonNegativeError(s.value) });
};

/** Errores por campo del paso; objeto vacío si el paso está completo. */
export const validateStep = (step: SetupStep, draft: SetupDraft, today: LocalDate): StepErrors => {
  switch (step) {
    case 'TIPO_INGRESO':
      return draft.incomeType ? {} : { tipoIngreso: 'NOMBRE_REQUERIDO' };
    case 'TIPO_GASTO':
      return draft.expenseStyle ? {} : { tipoGasto: 'NOMBRE_REQUERIDO' };
    case 'INGRESO_FIJO':
      return validateFixedIncome(draft, today);
    case 'INGRESO_VARIABLE':
      return validateVariableIncome(draft, today);
    case 'PAGOS_FIJOS':
      return validatePayments(draft);
    case 'ESTIMADOS':
      return clean({
        colchon: nonNegativeError(draft.cushionCents),
        estimados: Object.values(draft.categoryEstimates ?? {}).every((c) => nonNegativeError(c) === undefined)
          ? undefined
          : 'MONTO_INVALIDO',
      });
    case 'COLCHON':
      return clean({ colchon: nonNegativeError(draft.cushionCents) });
    case 'SALDO':
      return clean({ saldo: nonNegativeError(draft.openingBalanceCents) });
    case 'META':
      return validateSavings(draft);
    case 'RESUMEN':
      return {};
  }
};

/** Primer paso incompleto, para retomar donde quedó. */
export const firstIncompleteStep = (draft: SetupDraft, today: LocalDate): SetupStep => {
  const steps = setupSteps(draft);
  return steps.find((s) => Object.keys(validateStep(s, draft, today)).length > 0) ?? 'RESUMEN';
};
