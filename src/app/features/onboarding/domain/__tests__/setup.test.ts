import { resumePage, SETUP_PAGES, type SetupDraft, setupSteps, validatePage, validateStep } from '@/app/features/onboarding/domain/setup-draft';
import { draftToProfile, pendingFixedFromDraft, previewSetup, setupSuggestions, withSuggestions } from '@/app/features/onboarding/domain/setup-preview';

const TODAY = '2026-12-16';

const fixedIncome = { amountCents: 300_000, frequency: 'MENSUAL' as const, payDays: [30], nextPayDate: '2026-12-30' };
const rent = { name: 'Alquiler', amountCents: 80_000, dueDay: 1, categoryName: 'Servicios', paidThisPeriod: true };
const light = { name: 'Luz', amountCents: 12_000, dueDay: 18, categoryName: 'Servicios', paidThisPeriod: false };
const internet = { name: 'Internet', amountCents: 9_000, dueDay: 25, categoryName: 'Servicios', paidThisPeriod: false };

const combos: Record<string, SetupDraft> = {
  'fijo + fijos': {
    incomeType: 'FIJO',
    expenseStyle: 'FIJOS',
    fixedIncome,
    fixedPayments: [rent, light, internet],
    cushionCents: 5_000,
    openingBalanceCents: 190_000,
    savings: { mode: 'PORCENTAJE', value: 1_000 },
  },
  'fijo + fluctuantes': {
    incomeType: 'FIJO',
    expenseStyle: 'FLUCTUANTES',
    fixedIncome,
    categoryEstimates: { Comida: 60_000 },
    fixedPayments: [],
    cushionCents: 15_000,
    openingBalanceCents: 190_000,
    savings: { mode: 'MONTO', value: 30_000 },
  },
  'variable + fijos': {
    incomeType: 'VARIABLE',
    expenseStyle: 'FIJOS',
    variableIncome: { availableCents: 130_000, nextEstimatedDate: null, referenceMonthlyCents: 200_000, savingsPercent: 1_500 },
    fixedPayments: [light, internet],
    cushionCents: 15_000,
  },
  'variable + fluctuantes': {
    incomeType: 'VARIABLE',
    expenseStyle: 'FLUCTUANTES',
    variableIncome: { availableCents: 40_000, nextEstimatedDate: '2026-12-22', referenceMonthlyCents: null, savingsPercent: 1_000 },
    categoryEstimates: {},
    fixedPayments: [],
    cushionCents: 5_000,
  },
};

describe('configuración inicial: 4 combinaciones', () => {
  it('pasos de cada combinación, sin preguntas repetidas', () => {
    expect(setupSteps(combos['fijo + fijos'])).toEqual([
      'TIPO_INGRESO', 'TIPO_GASTO', 'INGRESO_FIJO', 'PAGOS_FIJOS', 'COLCHON', 'SALDO', 'META', 'RESUMEN',
    ]);
    expect(setupSteps(combos['fijo + fluctuantes'])).toEqual([
      'TIPO_INGRESO', 'TIPO_GASTO', 'INGRESO_FIJO', 'ESTIMADOS', 'PAGOS_FIJOS', 'SALDO', 'META', 'RESUMEN',
    ]);
    // Variable: el disponible es el saldo y el % de ahorro va en su paso → sin SALDO ni META
    expect(setupSteps(combos['variable + fijos'])).toEqual([
      'TIPO_INGRESO', 'TIPO_GASTO', 'INGRESO_VARIABLE', 'PAGOS_FIJOS', 'COLCHON', 'RESUMEN',
    ]);
    expect(setupSteps(combos['variable + fluctuantes'])).toEqual([
      'TIPO_INGRESO', 'TIPO_GASTO', 'INGRESO_VARIABLE', 'ESTIMADOS', 'PAGOS_FIJOS', 'RESUMEN',
    ]);
  });

  it.each(Object.entries(combos))('%s: todos los pasos válidos y llega al resumen', (_name, draft) => {
    for (const step of setupSteps(draft)) expect(validateStep(step, draft, TODAY)).toEqual({});
    for (const page of SETUP_PAGES) expect(validatePage(page, draft, TODAY)).toEqual({});
    expect(resumePage('RESUMEN', draft, TODAY)).toBe('NUMERO');
  });

  it.each(Object.entries(combos))('%s: genera un presupuesto no negativo', (_name, draft) => {
    const { budget } = previewSetup(draft, TODAY);
    expect(budget.budgetCents).toBeGreaterThanOrEqual(0);
    expect(budget.daysToCover).toBeGreaterThanOrEqual(1);
  });

  it('fijo + fijos: (1 900 − 210 − 50) / 14 sin ahorro aún (no cobró)', () => {
    const { budget } = previewSetup(combos['fijo + fijos'], TODAY);
    // alquiler ya pagado este mes y el de enero vence después del cobro → no se reserva
    expect(budget.pendingFixedCents).toBe(21_000);
    expect(budget.budgetCents).toBe(Math.floor((190_000 - 21_000 - 5_000) / 14));
  });

  it('variable: el disponible es el saldo inicial y no se pregunta de nuevo', () => {
    const profile = draftToProfile(combos['variable + fijos'], TODAY);
    expect(profile.openingBalanceCents).toBe(130_000);
    expect(profile.savings).toEqual({ mode: 'PORCENTAJE', value: 1_500 });
  });

  it('variable + fluctuantes: no alcanza → faltante y ajustes', () => {
    const draft = { ...combos['variable + fluctuantes'], fixedPayments: [{ ...rent, dueDay: 20, paidThisPeriod: false }] };
    const { budget } = previewSetup(draft, TODAY);
    expect(budget.shortfallCents).toBe(80_000 + 5_000 - 40_000);
  });
});

describe('validación de la configuración', () => {
  it('detecta campos inválidos', () => {
    expect(validateStep('TIPO_INGRESO', {}, TODAY)).toHaveProperty('tipoIngreso');
    const bad: SetupDraft = { incomeType: 'FIJO', fixedIncome: { amountCents: -1, frequency: 'QUINCENAL', payDays: [15], nextPayDate: '2026-12-01' } };
    expect(Object.keys(validateStep('INGRESO_FIJO', bad, TODAY)).sort()).toEqual(['diasCobro', 'monto', 'proximoCobro']);
    expect(validateStep('INGRESO_VARIABLE', { variableIncome: { availableCents: 0, savingsPercent: 1_000, nextEstimatedDate: TODAY } }, TODAY))
      .toEqual({ proximoCobro: 'FECHA_INVALIDA' });
    expect(validateStep('PAGOS_FIJOS', { fixedPayments: [{ ...light, name: ' ', dueDay: 32 }] }, TODAY))
      .toEqual({ 'pago.0.nombre': 'NOMBRE_REQUERIDO', 'pago.0.vencimiento': 'DIA_INVALIDO' });
  });

  it('retoma donde quedó, o antes si falta algo; también un borrador de una versión anterior', () => {
    expect(resumePage('TIPO_GASTO', { incomeType: 'FIJO' }, TODAY)).toBe('INGRESO');
    expect(resumePage('PAGOS_FIJOS', { incomeType: 'FIJO', fixedIncome }, TODAY)).toBe('PAGOS');
    expect(resumePage('META', { incomeType: 'FIJO', expenseStyle: 'FIJOS', fixedIncome }, TODAY)).toBe('SALDO');
  });

  it('con ingreso variable, lo que tienes se pide en la pantalla del saldo', () => {
    const draft: SetupDraft = { incomeType: 'VARIABLE', variableIncome: { savingsPercent: 1_000 } };
    expect(validatePage('INGRESO', draft, TODAY)).toEqual({});
    expect(validatePage('SALDO', draft, TODAY)).toHaveProperty('saldo');
  });
});

describe('sugerencias explicables', () => {
  it('colchón 5 % del sueldo y reparto del dinero libre', () => {
    const s = setupSuggestions(combos['fijo + fijos'], TODAY);
    expect(s.cushionCents).toBe(15_000);
    expect(s.cushionExplanation).toBe('PORCENTAJE_SUELDO');
    // 3 000 − (800 + 120 + 90) − 300 = 1 690
    expect(s.freeMonthlyCents).toBe(169_000);
    // Un mes normal deja S/ 1 690, pero ahora tiene S/ 1 640: se reparte lo que hay.
    expect(s.assignable.maxCents).toBe(164_000);
    expect(s.categoryBudgets.Comida).toBe(57_400);
  });

  it('con S/ 100 los límites sugeridos suman S/ 100, aunque el sueldo sea mayor y falten 2 días de mes', () => {
    const s = setupSuggestions({ ...combos['fijo + fluctuantes'], openingBalanceCents: 10_000, cushionCents: 0, fixedIncome: { ...fixedIncome, nextPayDate: '2027-01-30' } }, '2026-12-30');
    expect(Object.values(s.categoryBudgets).reduce((a, b) => a + b, 0)).toBe(10_000);
  });

  it('lo que no se preguntó sale sugerido y pasa todas las comprobaciones', () => {
    const answered: SetupDraft = { incomeType: 'FIJO', fixedIncome, openingBalanceCents: 190_000 };
    const draft = withSuggestions(answered, TODAY);
    expect(draft).toMatchObject({ expenseStyle: 'FLUCTUANTES', cushionCents: 15_000, savings: { mode: 'PORCENTAJE', value: 1_000 } });
    expect(validatePage('NUMERO', draft, TODAY)).toEqual({});
    expect(withSuggestions({ ...answered, fixedPayments: [{ ...rent, amountCents: 160_000 }] }, TODAY).expenseStyle).toBe('FIJOS');
    // Lo que la persona eligió no se toca.
    expect(withSuggestions({ ...answered, cushionCents: 0 }, TODAY).cushionCents).toBe(0);
    const variable = withSuggestions({ incomeType: 'VARIABLE', variableIncome: { availableCents: 40_000 } }, TODAY);
    expect(validatePage('NUMERO', variable, TODAY)).toEqual({});
  });

  it('variable sin promedio: monto base S/ 50', () => {
    const s = setupSuggestions(combos['variable + fluctuantes'], TODAY);
    expect(s.cushionCents).toBe(5_000);
    expect(s.cushionExplanation).toBe('MONTO_BASE');
  });

  it('pagos fijos pendientes incluyen el vencido no pagado de este mes', () => {
    const overdue = { ...light, dueDay: 5 };
    expect(pendingFixedFromDraft([overdue], TODAY, '2026-12-29')).toBe(12_000);
    expect(pendingFixedFromDraft([{ ...overdue, paidThisPeriod: true }], TODAY, '2026-12-29')).toBe(0);
  });
});
