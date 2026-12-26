import { msg, t } from '@/app/shared/i18n';
import { addDays } from '@/app/shared/domain/calendar';
import { nextPayDateAfter, type PayFrequency } from '@/app/features/budget/domain/financial-profile';
import { parsePercentInput } from '@/app/shared/domain/money';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { Choice, OptionCard, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Chip, Wrap } from '@/app/shared/presentation/components/primitives';
import { CentsInput, DateInput, errorFor, NotSureHelper, Question, type StepProps } from './step-kit';

export const IncomeTypeStep = ({ draft, update, errors }: StepProps) => (
  <>
    <Question title={t('¿Cómo recibes tu dinero?')} help={t('Puedes cambiarlo después.')} />
    <OptionCard
      title={t('Fijo')}
      example={t('Mismo monto, misma fecha. Ej.: sueldo.')}
      icon="calendar-check-outline"
      selected={draft.incomeType === 'FIJO'}
      onPress={() => update({ incomeType: 'FIJO' })}
    />
    <OptionCard
      title={t('Variable')}
      example={t('Cambia cada vez. Ej.: ventas, taxi.')}
      icon="chart-line-variant"
      selected={draft.incomeType === 'VARIABLE'}
      onPress={() => update({ incomeType: 'VARIABLE' })}
    />
    <NotSureHelper
      question={t('¿Los últimos 3 meses cobraste igual y en la misma fecha?')}
      onYes={() => update({ incomeType: 'FIJO' })}
      onNo={() => update({ incomeType: 'VARIABLE' })}
    />
    {errors.tipoIngreso && <ErrorText text={t('Elige una opción para continuar.')} />}
  </>
);

export const ExpenseStyleStep = ({ draft, update, errors }: StepProps) => (
  <>
    <Question title={t('¿Cómo son tus gastos?')} />
    <OptionCard
      title={t('Mayormente fijos')}
      example={t('Alquiler, servicios, cuotas.')}
      icon="repeat"
      selected={draft.expenseStyle === 'FIJOS'}
      onPress={() => update({ expenseStyle: 'FIJOS' })}
    />
    <OptionCard
      title={t('Fluctuantes')}
      example={t('Comida, salidas, compras.')}
      icon="swap-vertical"
      selected={draft.expenseStyle === 'FLUCTUANTES'}
      onPress={() => update({ expenseStyle: 'FLUCTUANTES' })}
    />
    <NotSureHelper
      question={t('¿Más de la mitad de tus gastos se repite cada mes?')}
      onYes={() => update({ expenseStyle: 'FIJOS' })}
      onNo={() => update({ expenseStyle: 'FLUCTUANTES' })}
    />
    {errors.tipoGasto && <ErrorText text={t('Elige una opción para continuar.')} />}
  </>
);

const FREQUENCIES = [
  { value: 'SEMANAL', label: msg('Semanal') },
  { value: 'QUINCENAL', label: msg('Quincenal') },
  { value: 'MENSUAL', label: msg('Mensual') },
] as const;

const PAY_DAY_PRESETS: Record<PayFrequency, { label: string; days: number[] }[]> = {
  SEMANAL: [],
  QUINCENAL: [
    { label: msg('15 y fin de mes'), days: [15, 31] },
    { label: msg('1 y 15'), days: [1, 15] },
    { label: msg('10 y 25'), days: [10, 25] },
  ],
  MENSUAL: [
    { label: msg('Fin de mes'), days: [31] },
    { label: msg('Día 1'), days: [1] },
    { label: msg('Día 15'), days: [15] },
    { label: msg('Día 30'), days: [30] },
  ],
};

export const FixedIncomeFields = ({ draft, update, errors, today }: StepProps) => {
  const f = draft.fixedIncome ?? {};
  const setFixed = (patch: typeof f) => update({ fixedIncome: { ...f, ...patch } });

  // Al elegir días de cobro proponemos la próxima fecha (editable).
  const choosePayDays = (frequency: PayFrequency, payDays: number[]) => {
    const next = nextPayDateAfter({ frequency, payDays, anchorDate: today }, addDays(today, -1));
    setFixed({ frequency, payDays, nextPayDate: next });
  };

  return (
    <>
      <CentsInput label={t('Monto por cobro')} cents={f.amountCents} onCents={(c) => setFixed({ amountCents: c ?? undefined })} error={errorFor(errors, 'monto')} />
      <AppText variant="label">{t('¿Cada cuánto cobras?')}</AppText>
      <Choice options={FREQUENCIES.map((x) => ({ ...x, label: t(x.label) }))} value={f.frequency} onChange={(frequency) => setFixed({ frequency, payDays: frequency === 'SEMANAL' ? [] : undefined, nextPayDate: undefined })} />
      {f.frequency && f.frequency !== 'SEMANAL' && (
        <>
          <AppText variant="label">{t('¿Qué días cobras?')}</AppText>
          <Wrap>
            {PAY_DAY_PRESETS[f.frequency].map((p) => (
              <Chip
                key={p.label}
                label={t(p.label)}
                selected={JSON.stringify(f.payDays) === JSON.stringify(p.days)}
                onPress={() => choosePayDays(f.frequency as PayFrequency, p.days)}
              />
            ))}
          </Wrap>
          <TextField
            label={f.frequency === 'QUINCENAL' ? t('U otros días (ej.: 7 y 22)') : t('U otro día (1 a 31)')}
            keyboardType="numbers-and-punctuation"
            placeholder={f.frequency === 'QUINCENAL' ? t('7 y 22') : '25'}
            onChangeText={(text) => {
              const days = (text.match(/\d+/g) ?? []).map(Number).sort((a, b) => a - b);
              if (days.length) choosePayDays(f.frequency as PayFrequency, days);
            }}
            error={errorFor(errors, 'diasCobro')}
            hint={t('Usa 31 para fin de mes.')}
          />
        </>
      )}
      {f.frequency && (
        <DateInput
          key={`${f.frequency}-${(f.payDays ?? []).join(',')}`}
          label={t('Próxima fecha de cobro')}
          value={f.nextPayDate}
          onDate={(d) => setFixed({ nextPayDate: d ?? undefined, ...(f.frequency === 'SEMANAL' ? { payDays: [] } : {}) })}
          error={errorFor(errors, 'proximoCobro')}
        />
      )}
    </>
  );
};

export const VariableIncomeFields = ({ draft, update, errors, editing }: StepProps) => {
  const v = draft.variableIncome ?? {};
  const setVar = (patch: typeof v) => update({ variableIncome: { ...v, ...patch } });
  return (
    <>
      {!editing && <CentsInput label={t('Dinero disponible hoy')} cents={v.availableCents} onCents={(c) => setVar({ availableCents: c ?? undefined })} error={errorFor(errors, 'disponible')} hint={t('Efectivo, cuentas y Yape/Plin.')} />}
      <DateInput label={t('Próximo cobro (opcional)')} value={v.nextEstimatedDate} onDate={(d) => setVar({ nextEstimatedDate: d })} error={errorFor(errors, 'proximoCobro')} hint={t('Sin fecha, se reparte hasta fin de mes.')} />
      <CentsInput label={t('Promedio al mes (opcional)')} cents={v.referenceMonthlyCents} onCents={(c) => setVar({ referenceMonthlyCents: c })} error={errorFor(errors, 'promedio')} hint={t('Solo para sugerirte montos.')} />
      <AppText variant="label">{t('¿Cuánto de cada ingreso ahorras?')}</AppText>
      <Choice
        options={[500, 1000, 1500, 2000].map((bp) => ({ value: String(bp), label: `${bp / 100} %` }))}
        value={v.savingsPercent === undefined ? undefined : String(v.savingsPercent)}
        onChange={(bp) => setVar({ savingsPercent: Number(bp) })}
      />
      <TextField
        label={t('U otro porcentaje')}
        keyboardType="number-pad"
        placeholder={t('Ej.: 12')}
        onChangeText={(text) => setVar({ savingsPercent: text.trim() === '' ? undefined : (parsePercentInput(text) ?? -1) })}
        error={errorFor(errors, 'ahorro')}
      />
    </>
  );
};

export const FixedIncomeStep = (props: StepProps) => (
  <>
    <Question title={t('Tu ingreso fijo')} help={t('Te avisaremos el día de cobro.')} />
    <FixedIncomeFields {...props} />
  </>
);

export const VariableIncomeStep = (props: StepProps) => (
  <>
    <Question title={t('Tu ingreso variable')} help={t('Solo contamos el dinero que ya tienes.')} />
    <VariableIncomeFields {...props} />
  </>
);
