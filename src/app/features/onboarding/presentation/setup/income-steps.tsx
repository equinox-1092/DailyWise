import { addDays } from '@/app/shared/domain/calendar';
import { nextPayDateAfter, type PayFrequency } from '@/app/features/budget/domain/financial-profile';
import { Choice, OptionCard, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Chip, Wrap } from '@/app/shared/presentation/components/primitives';
import { CentsInput, DateInput, errorFor, Note, NotSureHelper, Question, type StepProps } from './step-kit';

export const IncomeTypeStep = ({ draft, update, errors }: StepProps) => (
  <>
    <Question title="¿Cómo recibes tu dinero?" help="Puedes cambiarlo después desde tu perfil." />
    <OptionCard
      title="Fijo"
      example="El mismo monto en la misma fecha. Ej.: sueldo de S/ 2,500 cada fin de mes."
      icon="calendar-check-outline"
      selected={draft.incomeType === 'FIJO'}
      onPress={() => update({ incomeType: 'FIJO' })}
    />
    <OptionCard
      title="Variable"
      example="Cambia cada vez. Ej.: ventas, taxi, trabajos independientes."
      icon="chart-line-variant"
      selected={draft.incomeType === 'VARIABLE'}
      onPress={() => update({ incomeType: 'VARIABLE' })}
    />
    <NotSureHelper
      question="En los últimos 3 meses, ¿recibiste casi el mismo monto en la misma fecha?"
      onYes={() => update({ incomeType: 'FIJO' })}
      onNo={() => update({ incomeType: 'VARIABLE' })}
    />
    {errors.tipoIngreso && <AppText muted>Elige una opción para continuar.</AppText>}
  </>
);

export const ExpenseStyleStep = ({ draft, update, errors }: StepProps) => (
  <>
    <Question title="¿Cómo son tus gastos?" help="Con ambos tipos puedes registrar pagos fijos y gastos del día a día." />
    <OptionCard
      title="Mayormente fijos"
      example="Casi lo mismo cada mes: alquiler, servicios, cuotas."
      icon="repeat"
      selected={draft.expenseStyle === 'FIJOS'}
      onPress={() => update({ expenseStyle: 'FIJOS' })}
    />
    <OptionCard
      title="Fluctuantes"
      example="Cambian según la semana: comida, salidas, compras."
      icon="swap-vertical"
      selected={draft.expenseStyle === 'FLUCTUANTES'}
      onPress={() => update({ expenseStyle: 'FLUCTUANTES' })}
    />
    <NotSureHelper
      question="¿Más de la mitad de lo que gastas al mes son pagos que se repiten con el mismo monto?"
      onYes={() => update({ expenseStyle: 'FIJOS' })}
      onNo={() => update({ expenseStyle: 'FLUCTUANTES' })}
    />
    {errors.tipoGasto && <AppText muted>Elige una opción para continuar.</AppText>}
  </>
);

const FREQUENCIES = [
  { value: 'SEMANAL', label: 'Semanal' },
  { value: 'QUINCENAL', label: 'Quincenal' },
  { value: 'MENSUAL', label: 'Mensual' },
] as const;

const PAY_DAY_PRESETS: Record<PayFrequency, { label: string; days: number[] }[]> = {
  SEMANAL: [],
  QUINCENAL: [
    { label: '15 y fin de mes', days: [15, 31] },
    { label: '1 y 15', days: [1, 15] },
    { label: '10 y 25', days: [10, 25] },
  ],
  MENSUAL: [
    { label: 'Fin de mes', days: [31] },
    { label: 'Día 1', days: [1] },
    { label: 'Día 15', days: [15] },
    { label: 'Día 30', days: [30] },
  ],
};

export const FixedIncomeStep = ({ draft, update, errors, today }: StepProps) => {
  const f = draft.fixedIncome ?? {};
  const setFixed = (patch: typeof f) => update({ fixedIncome: { ...f, ...patch } });

  // Al elegir días de cobro proponemos la próxima fecha (editable).
  const choosePayDays = (frequency: PayFrequency, payDays: number[]) => {
    const next = nextPayDateAfter({ frequency, payDays, anchorDate: today }, addDays(today, -1));
    setFixed({ frequency, payDays, nextPayDate: next });
  };

  return (
    <>
      <Question title="Tu ingreso fijo" help="Lo registrarás cuando lo recibas; te lo recordaremos ese día." />
      <CentsInput label="Monto que recibes cada vez" cents={f.amountCents} onCents={(c) => setFixed({ amountCents: c ?? undefined })} error={errorFor(errors, 'monto')} />
      <AppText variant="label">¿Cada cuánto cobras?</AppText>
      <Choice options={FREQUENCIES} value={f.frequency} onChange={(frequency) => setFixed({ frequency, payDays: frequency === 'SEMANAL' ? [] : undefined, nextPayDate: undefined })} />
      {f.frequency && f.frequency !== 'SEMANAL' && (
        <>
          <AppText variant="label">¿Qué días cobras?</AppText>
          <Wrap>
            {PAY_DAY_PRESETS[f.frequency].map((p) => (
              <Chip
                key={p.label}
                label={p.label}
                selected={JSON.stringify(f.payDays) === JSON.stringify(p.days)}
                onPress={() => choosePayDays(f.frequency as PayFrequency, p.days)}
              />
            ))}
          </Wrap>
          <TextField
            label={f.frequency === 'QUINCENAL' ? 'U otros días (ej.: 7 y 22)' : 'U otro día (1 a 31)'}
            keyboardType="numbers-and-punctuation"
            placeholder={f.frequency === 'QUINCENAL' ? '7 y 22' : '25'}
            onChangeText={(t) => {
              const days = (t.match(/\d+/g) ?? []).map(Number).sort((a, b) => a - b);
              if (days.length) choosePayDays(f.frequency as PayFrequency, days);
            }}
            error={errorFor(errors, 'diasCobro')}
            hint="31 significa fin de mes (en febrero será el 28 o 29)."
          />
        </>
      )}
      {f.frequency && (
        <DateInput
          key={`${f.frequency}-${(f.payDays ?? []).join(',')}`}
          label="Próxima fecha de cobro"
          value={f.nextPayDate}
          onDate={(d) => setFixed({ nextPayDate: d ?? undefined, ...(f.frequency === 'SEMANAL' ? { payDays: [] } : {}) })}
          error={errorFor(errors, 'proximoCobro')}
          hint="Tu presupuesto diario cubre los días hasta esa fecha."
        />
      )}
    </>
  );
};

export const VariableIncomeStep = ({ draft, update, errors, editing }: StepProps) => {
  const v = draft.variableIncome ?? {};
  const setVar = (patch: typeof v) => update({ variableIncome: { ...v, ...patch } });
  return (
    <>
      <Question title="Tu ingreso variable" help="Solo usamos el dinero que ya recibiste. Nada de lo que esperas cobrar se cuenta como disponible." />
      {!editing && <CentsInput label="Dinero disponible hoy" cents={v.availableCents} onCents={(c) => setVar({ availableCents: c ?? undefined })} error={errorFor(errors, 'disponible')} hint="Efectivo + cuentas + billeteras (Yape/Plin)." />}
      <DateInput label="Próximo cobro estimado (opcional)" value={v.nextEstimatedDate} onDate={(d) => setVar({ nextEstimatedDate: d })} error={errorFor(errors, 'proximoCobro')} hint="Sin fecha, tu dinero se reparte hasta fin de mes." />
      <CentsInput label="Promedio mensual de referencia (opcional)" cents={v.referenceMonthlyCents} onCents={(c) => setVar({ referenceMonthlyCents: c })} error={errorFor(errors, 'promedio')} hint="Solo para sugerirte montos. No cuenta como disponible." />
      <AppText variant="label">¿Qué porcentaje de cada ingreso quieres ahorrar?</AppText>
      <Choice
        options={[500, 1000, 1500, 2000].map((bp) => ({ value: String(bp), label: `${bp / 100} %` }))}
        value={v.savingsPercent === undefined ? undefined : String(v.savingsPercent)}
        onChange={(bp) => setVar({ savingsPercent: Number(bp) })}
      />
      <TextField
        label="U otro porcentaje"
        keyboardType="number-pad"
        placeholder="Ej.: 12"
        onChangeText={(t) => setVar({ savingsPercent: t.trim() === '' ? undefined : Math.round(Number(t) * 100) })}
        error={errorFor(errors, 'ahorro')}
      />
      <Note>Cada vez que registres un ingreso, te propondremos apartar ese porcentaje.</Note>
    </>
  );
};
