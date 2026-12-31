import { addDays, isValidLocalDate, type LocalDate } from '@/app/shared/domain/calendar';
import { type ExpenseStyle, type IncomeType, monthlyEquivalent, type PayFrequency, type SavingsMode } from '@/app/features/budget/domain/financial-profile';
import { FIXED_NAME_MAX } from '@/app/features/fixed-payments/domain/fixed-payment';
import type { DomainErrorCode } from '@/app/shared/domain/errors';
import { amountError, type Cents, nonNegativeError } from '@/app/shared/domain/money';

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
  /** Parte de lo que tiene hoy que ya es ahorro: queda separada y no se reparte entre los días. */
  alreadySavedCents?: Cents;
  /** Solo ingreso fijo: su último sueldo está dentro de lo que tiene hoy. */
  hasLastSalary?: boolean;
  /** Solo si abre la cuenta días antes de cobrar: ese sueldo es el del próximo cobro, que llegó antes. */
  salaryIsNext?: boolean;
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

/** Lo que tiene hoy, según cómo recibe su dinero. */
export const cashToday = (draft: SetupDraft): Cents | undefined =>
  draft.incomeType === 'VARIABLE' ? draft.variableIncome?.availableCents : draft.openingBalanceCents;

export type StepErrors = Partial<Record<string, DomainErrorCode>>;

/** Próximo cobro: más allá de un año el presupuesto diario cae a 0 y se crean miles de vencimientos. */
const MAX_PAY_DATE_DAYS = 366;
const payDateError = (date: LocalDate, from: LocalDate, today: LocalDate): DomainErrorCode | undefined => {
  if (!isValidLocalDate(date) || date < from) return 'FECHA_INVALIDA';
  return date > addDays(today, MAX_PAY_DATE_DAYS) ? 'FECHA_LEJANA' : undefined;
};

/** No puede tener ahorrado más de lo que tiene. */
const alreadySavedError = (draft: SetupDraft): DomainErrorCode | undefined => {
  const saved = draft.alreadySavedCents ?? 0;
  return nonNegativeError(saved) ?? (saved > (cashToday(draft) ?? 0) ? 'SALDO_INSUFICIENTE' : undefined);
};

/** Tope del ahorro en puntos básicos: con más no quedaría de qué vivir. */
export const MAX_SAVINGS = 9_000;
const percentError = (bp: number | undefined): DomainErrorCode | undefined =>
  bp === undefined || !Number.isInteger(bp) || bp < 0 || bp > MAX_SAVINGS ? 'PORCENTAJE_INVALIDO' : undefined;

const validDay = (d: number): boolean => Number.isInteger(d) && d >= 1 && d <= 31;

const clean = (errors: StepErrors): StepErrors =>
  Object.fromEntries(Object.entries(errors).filter(([, v]) => v !== undefined));

const validateFixedIncome = (draft: SetupDraft, today: LocalDate): StepErrors => {
  const f = draft.fixedIncome ?? {};
  const expectedDays = f.frequency === 'QUINCENAL' ? 2 : f.frequency === 'MENSUAL' ? 1 : 0;
  const days = f.payDays ?? [];
  return clean({
    monto: amountError(f.amountCents ?? 0),
    frecuencia: f.frequency && ['SEMANAL', 'QUINCENAL', 'MENSUAL'].includes(f.frequency) ? undefined : 'DIA_INVALIDO',
    diasCobro:
      f.frequency && f.frequency !== 'SEMANAL' && (new Set(days).size !== expectedDays || days.length !== expectedDays || !days.every(validDay))
        ? 'DIA_INVALIDO'
        : undefined,
    proximoCobro: payDateError(f.nextPayDate ?? '', today, today),
  });
};

const validateVariableIncome = (draft: SetupDraft, today: LocalDate): StepErrors => {
  const v = draft.variableIncome ?? {};
  const estimated = v.nextEstimatedDate;
  return clean({
    disponible: nonNegativeError(v.availableCents ?? -1),
    proximoCobro: estimated ? payDateError(estimated, addDays(today, 1), today) : undefined,
    promedio: v.referenceMonthlyCents == null ? undefined : amountError(v.referenceMonthlyCents),
    ahorro: percentError(v.savingsPercent),
    ahorrado: alreadySavedError(draft),
  });
};

const validatePayments = (draft: SetupDraft): StepErrors => {
  const errors: StepErrors = {};
  (draft.fixedPayments ?? []).forEach((p, i) => {
    if (!p.name.trim()) errors[`pago.${i}.nombre`] = 'NOMBRE_REQUERIDO';
    else if (p.name.trim().length > FIXED_NAME_MAX) errors[`pago.${i}.nombre`] = 'TEXTO_MUY_LARGO';
    const amount = amountError(p.amountCents);
    if (amount) errors[`pago.${i}.monto`] = amount;
    if (!validDay(p.dueDay)) errors[`pago.${i}.vencimiento`] = 'DIA_INVALIDO';
  });
  return errors;
};

const validateSavings = (draft: SetupDraft): StepErrors => {
  const s = draft.savings;
  if (!s) return { meta: 'PORCENTAJE_INVALIDO' };
  if (s.mode === 'PORCENTAJE') return clean({ meta: percentError(s.value) });
  const { amountCents, frequency } = draft.fixedIncome ?? {};
  const income = amountCents && frequency ? monthlyEquivalent({ amountCents, schedule: { frequency, payDays: [], anchorDate: '' } }) : null;
  return clean({ meta: nonNegativeError(s.value) ?? (income !== null && s.value > income ? 'AHORRO_MAYOR_INGRESO' : undefined) });
};

/** Errores por campo del paso; objeto vacío si el paso está completo. */
export const validateStep = (step: SetupStep, draft: SetupDraft, today: LocalDate): StepErrors => {
  switch (step) {
    case 'TIPO_INGRESO':
      return draft.incomeType === 'FIJO' || draft.incomeType === 'VARIABLE' ? {} : { tipoIngreso: 'NOMBRE_REQUERIDO' };
    case 'TIPO_GASTO':
      return draft.expenseStyle === 'FIJOS' || draft.expenseStyle === 'FLUCTUANTES' ? {} : { tipoGasto: 'NOMBRE_REQUERIDO' };
    case 'INGRESO_FIJO':
      return validateFixedIncome(draft, today);
    case 'INGRESO_VARIABLE':
      return validateVariableIncome(draft, today);
    case 'PAGOS_FIJOS':
      return validatePayments(draft);
    case 'ESTIMADOS':
      return clean({
        colchon: nonNegativeError(draft.cushionCents ?? -1),
        estimados: Object.values(draft.categoryEstimates ?? {}).map(nonNegativeError).find(Boolean),
      });
    case 'COLCHON':
      return clean({ colchon: nonNegativeError(draft.cushionCents ?? -1) });
    case 'SALDO':
      return clean({ saldo: nonNegativeError(draft.openingBalanceCents ?? -1), ahorrado: alreadySavedError(draft) });
    case 'META':
      return validateSavings(draft);
    case 'RESUMEN':
      return {};
  }
};

/** Las pantallas de los primeros pasos. Cada una reúne varias comprobaciones. */
export const SETUP_PAGES = ['INGRESO', 'PAGOS', 'SALDO', 'NUMERO'] as const;
export type SetupPage = (typeof SETUP_PAGES)[number];

/** Paso con el que se guarda cada pantalla, y pantalla de cada paso (también de los borradores de versiones anteriores). */
export const STEP_OF: Record<SetupPage, SetupStep> = { INGRESO: 'TIPO_INGRESO', PAGOS: 'PAGOS_FIJOS', SALDO: 'SALDO', NUMERO: 'RESUMEN' };
const PAGE_OF: Record<SetupStep, SetupPage> = {
  TIPO_INGRESO: 'INGRESO',
  INGRESO_FIJO: 'INGRESO',
  INGRESO_VARIABLE: 'INGRESO',
  PAGOS_FIJOS: 'PAGOS',
  SALDO: 'SALDO',
  TIPO_GASTO: 'NUMERO',
  ESTIMADOS: 'NUMERO',
  COLCHON: 'NUMERO',
  META: 'NUMERO',
  RESUMEN: 'NUMERO',
};

/** Con ingreso variable, el dinero disponible se pregunta en la pantalla del saldo y no en la del ingreso. */
export const validatePage = (page: SetupPage, draft: SetupDraft, today: LocalDate): StepErrors => {
  const variable = draft.incomeType === 'VARIABLE';
  switch (page) {
    case 'INGRESO': {
      const { disponible: _later, ahorrado: _too, ...rest } = validateStep(variable ? 'INGRESO_VARIABLE' : 'INGRESO_FIJO', draft, today);
      return { ...validateStep('TIPO_INGRESO', draft, today), ...rest };
    }
    case 'PAGOS':
      return validateStep('PAGOS_FIJOS', draft, today);
    case 'SALDO':
      return clean({ saldo: nonNegativeError(cashToday(draft) ?? -1), ahorrado: alreadySavedError(draft) });
    case 'NUMERO':
      return Object.assign({}, ...setupSteps(draft).map((step) => validateStep(step, draft, today))) as StepErrors;
  }
};

/** Dónde retomar un borrador: la pantalla en la que quedó, o antes si falta algo. */
export const resumePage = (saved: SetupStep, draft: SetupDraft, today: LocalDate): SetupPage => {
  const left = PAGE_OF[saved];
  return SETUP_PAGES.slice(0, SETUP_PAGES.indexOf(left)).find((p) => Object.keys(validatePage(p, draft, today)).length > 0) ?? left;
};
