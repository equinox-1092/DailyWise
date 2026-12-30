import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { type IncomeType, nextPayDateAfter, type PayFrequency } from '@/app/features/budget/domain/financial-profile';
import { addDays, dayOfMonth, type LocalDate } from '@/app/shared/domain/calendar';
import { nextDates } from '@/app/shared/domain/date-wheel';
import { parsePercentInput } from '@/app/shared/domain/money';
import { msg, t } from '@/app/shared/i18n';
import { DateField, DayField } from '@/app/shared/presentation/components/date-wheel';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { CentsInput, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Chip, Press, Row } from '@/app/shared/presentation/components/primitives';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { longDate, weekdayShort } from '@/app/shared/presentation/format/format';
import { font, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { errorFor, type StepProps, SubTitle } from './step-kit';

const HOW_OFTEN = [
  { value: 'MENSUAL', label: msg('Cada mes') },
  { value: 'QUINCENAL', label: msg('Quincena') },
  { value: 'SEMANAL', label: msg('Semana') },
] as const;

/** Sueldo fijo o ingreso que cambia. Lo respondido en cada uno se conserva al cambiar. */
export const IncomeTypeField = ({ draft, update }: Pick<StepProps, 'draft' | 'update'>) => (
  <SegmentedControl<IncomeType>
    options={[
      { value: 'FIJO', label: t('Ingreso fijo') },
      { value: 'VARIABLE', label: t('Ingreso variable') },
    ]}
    value={draft.incomeType ?? 'FIJO'}
    onChange={(incomeType) => update({ incomeType, ...(incomeType === 'FIJO' && { fixedIncome: { frequency: 'MENSUAL', ...draft.fixedIncome } }) })}
  />
);

/** Cada cuánto entra el sueldo fijo. */
export const HowOften = ({ draft, update }: Pick<StepProps, 'draft' | 'update'>) => {
  const f = draft.fixedIncome ?? {};
  const choose = (next: PayFrequency) => {
    if (next === f.frequency) return;
    // Otra frecuencia tiene otros días.
    update({ fixedIncome: { amountCents: f.amountCents, payDays: next === 'SEMANAL' ? [] : undefined, frequency: next } });
  };
  return (
    <Row gap={space.xs + 2} style={{ flexWrap: 'wrap' }}>
      {HOW_OFTEN.map((x) => (
        <View key={x.value} style={s.often}>
          <Chip label={t(x.label)} selected={x.value === f.frequency} tight onPress={() => choose(x.value)} />
        </View>
      ))}
    </Row>
  );
};

const PAIRS = [
  { label: msg('1 y 15'), days: [1, 15] },
  { label: msg('15 y fin de mes'), days: [15, 31] },
  { label: msg('10 y 25'), days: [10, 25] },
];
const same = (a: readonly number[] | undefined, b: readonly number[]) => JSON.stringify(a) === JSON.stringify(b);

/** Los próximos siete días: quien cobra por semana toca el suyo. */
const WeekStrip = ({ today, value, onPick }: { today: LocalDate; value: LocalDate | undefined; onPick: (d: LocalDate) => void }) => {
  const c = useTheme();
  return (
    <Row gap={space.xs} style={{ marginHorizontal: -space.sm }}>
      {Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => {
        const on = d === value;
        const fg = on ? c.onPrimarySoft : c.text;
        return (
          <Press key={d} accessibilityRole="radio" accessibilityLabel={longDate(d, today)} accessibilityState={{ checked: on }} onPress={() => onPick(d)} style={[s.day, { backgroundColor: on ? c.primarySoft : c.surfaceAlt }]}>
            <AppText variant="caption" color={on ? fg : c.textMuted}>
              {weekdayShort(d)}
            </AppText>
            <AppText variant="row" color={fg} style={on && { fontFamily: font.semibold }}>
              {dayOfMonth(d)}
            </AppText>
          </Press>
        );
      })}
    </Row>
  );
};

/** Cuándo cobras. Al elegir los días se propone la próxima fecha, que se puede cambiar. */
export const PayDays = ({ draft, update, errors, today }: StepProps) => {
  const f = draft.fixedIncome ?? {};
  const [others, setOthers] = useState(false);
  const setFixed = (patch: typeof f) => update({ fixedIncome: { ...f, ...patch } });
  if (!f.frequency) return null;
  const frequency = f.frequency;
  const choose = (days: number[]) => {
    const ready = days.every((d) => d > 0);
    const payDays = ready ? [...days].sort((a, b) => a - b) : days;
    setFixed({ payDays, nextPayDate: ready ? nextPayDateAfter({ frequency, payDays, anchorDate: today }, addDays(today, -1)) : undefined });
  };
  const next = (label: string) => (
    <DateField
      label={label}
      title={t('¿Cuándo cobras la próxima vez?')}
      today={today}
      min={today}
      max={nextDates(today, 366).max}
      value={f.nextPayDate}
      onDate={(d) => setFixed({ nextPayDate: d ?? undefined, ...(frequency === 'SEMANAL' ? { payDays: [] } : {}) })}
      error={errorFor(errors, 'proximoCobro')}
    />
  );
  if (frequency === 'SEMANAL')
    return (
      <>
        <SubTitle text={t('¿Cuándo es tu próximo cobro?')} />
        <WeekStrip today={today} value={f.nextPayDate} onPick={(nextPayDate) => setFixed({ nextPayDate, payDays: [] })} />
        {f.nextPayDate && (
          <AppText variant="note" muted>
            {t('{date}, y cada 7 días', { date: longDate(f.nextPayDate, today) })}
          </AppText>
        )}
        {next(t('Otra fecha'))}
      </>
    );
  if (frequency === 'MENSUAL')
    return (
      <>
        <DayField label={t('Cobro el día')} title={t('¿Qué día cobras?')} value={f.payDays?.[0]} onDay={(d) => choose([d])} error={errorFor(errors, 'diasCobro')} />
        {f.nextPayDate && next(t('Próximo cobro'))}
      </>
    );
  const custom = others || (f.payDays !== undefined && !PAIRS.some((p) => same(f.payDays, p.days)));
  const [first = 0, second = 0] = custom ? (f.payDays ?? []) : [];
  return (
    <>
      <SubTitle text={t('¿Qué días cobras?')} />
      <View style={s.grid}>
        {PAIRS.map((p) => (
          <View key={p.label} style={s.half}>
            <Chip
              label={t(p.label)}
              selected={!custom && same(f.payDays, p.days)}
              onPress={() => {
                setOthers(false);
                choose(p.days);
              }}
            />
          </View>
        ))}
        <View style={s.half}>
          <Chip label={t('Otros días')} selected={custom} onPress={() => setOthers(true)} />
        </View>
      </View>
      {custom && (
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <DayField label={t('Primero')} title={t('Primer día de cobro')} value={first} onDay={(d) => choose([d, second])} />
          </View>
          <View style={{ flex: 1 }}>
            <DayField label={t('Segundo')} title={t('Segundo día de cobro')} value={second} onDay={(d) => choose([first, d])} />
          </View>
        </Row>
      )}
      <ErrorText text={errorFor(errors, 'diasCobro')} />
      {f.nextPayDate && next(t('Próximo cobro'))}
    </>
  );
};

const SHARES = [500, 1_000, 1_500, 2_000];

/** Ingreso que cambia cada vez: qué parte se ahorra y, si se sabe, cuándo entra el próximo. */
export const VariableFields = ({ draft, update, errors, today }: StepProps) => {
  const v = draft.variableIncome ?? {};
  const setVar = (patch: typeof v) => update({ variableIncome: { ...v, ...patch } });
  const share = v.savingsPercent ?? 1_000;
  const [other, setOther] = useState(!SHARES.includes(share));
  return (
    <>
      <SubTitle text={t('¿Cuánto ahorras de cada ingreso?')} />
      <Row gap={space.xs + 2} style={{ flexWrap: 'wrap' }}>
        {SHARES.map((bp) => (
          <View key={bp} style={s.often}>
            <Chip
              label={`${bp / 100} %`}
              tight
              selected={!other && share === bp}
              onPress={() => {
                setOther(false);
                setVar({ savingsPercent: bp });
              }}
            />
          </View>
        ))}
        <View style={s.often}>
          <Chip label={t('Otro')} tight selected={other} onPress={() => setOther(true)} />
        </View>
      </Row>
      {other && (
        <TextField
          label={t('Porcentaje')}
          icon="percent-outline"
          keyboardType="decimal-pad"
          placeholder="12"
          defaultValue={share >= 0 ? String(share / 100) : ''}
          onChangeText={(text) => setVar({ savingsPercent: parsePercentInput(text) ?? -1 })}
          error={errorFor(errors, 'ahorro')}
        />
      )}
      <DateField
        label={t('Próximo cobro (opcional)')}
        title={t('¿Cuándo cobras la próxima vez?')}
        today={today}
        {...nextDates(today, 366)}
        optional
        value={v.nextEstimatedDate}
        onDate={(nextEstimatedDate) => setVar({ nextEstimatedDate })}
        error={errorFor(errors, 'proximoCobro')}
        hint={t('Sin fecha, se reparte hasta fin de mes')}
      />
      <CentsInput label={t('Promedio al mes (opcional)')} cents={v.referenceMonthlyCents} onCents={(c) => setVar({ referenceMonthlyCents: c })} error={errorFor(errors, 'promedio')} hint={t('Solo para sugerirte montos')} />
    </>
  );
};

const s = StyleSheet.create({
  // Caben en una fila; con letra grande bajan a la siguiente.
  often: { flexGrow: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  half: { flexBasis: '45%', flexGrow: 1 },
  day: { flex: 1, minHeight: 72, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
});
