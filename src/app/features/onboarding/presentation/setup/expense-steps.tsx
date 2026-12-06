import { View } from 'react-native';
import { syncSavings } from '@/app/features/budget/domain/savings';
import { DEFAULT_CATEGORIES } from '@/app/features/categories/domain/category';
import type { DraftFixedPayment } from '@/app/features/onboarding/domain/setup-draft';
import { referenceMonthlyIncome, setupSuggestions } from '@/app/features/onboarding/domain/setup-preview';
import { Choice, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, Chip, IconButton, Row, Wrap } from '@/app/shared/presentation/components/primitives';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { space } from '@/app/shared/presentation/theme/tokens';
import { CentsInput, errorFor, Note, Question, type StepProps } from './step-kit';

const QUICK_PAYMENTS = ['Alquiler', 'Luz', 'Agua', 'Internet', 'Celular'];

const PaymentRow = ({
  payment,
  index,
  errors,
  onChange,
  onRemove,
}: {
  payment: DraftFixedPayment;
  index: number;
  errors: StepProps['errors'];
  onChange: (p: DraftFixedPayment) => void;
  onRemove: () => void;
}) => (
  <Card>
    <Row style={{ justifyContent: 'space-between' }}>
      <AppText variant="heading">Pago {index + 1}</AppText>
      <IconButton icon="trash-can-outline" label={`Quitar pago ${index + 1}`} onPress={onRemove} />
    </Row>
    <TextField label="Nombre" value={payment.name} onChangeText={(name) => onChange({ ...payment, name })} error={errorFor(errors, `pago.${index}.nombre`)} />
    <CentsInput label="Monto" cents={payment.amountCents || null} onCents={(c) => onChange({ ...payment, amountCents: c ?? 0 })} error={errorFor(errors, `pago.${index}.monto`)} />
    <TextField
      label="Día de vencimiento"
      keyboardType="number-pad"
      defaultValue={payment.dueDay ? String(payment.dueDay) : ''}
      onChangeText={(t) => onChange({ ...payment, dueDay: Number(t) || 0 })}
      error={errorFor(errors, `pago.${index}.vencimiento`)}
      hint="1 a 31. 31 = fin de mes."
    />
    <AppText variant="label">Categoría</AppText>
    <Choice
      options={DEFAULT_CATEGORIES.map((c) => ({ value: c.name, label: c.name, icon: c.icon }))}
      value={payment.categoryName}
      onChange={(categoryName) => onChange({ ...payment, categoryName })}
    />
    <Chip
      label="Ya lo pagué este mes"
      icon={payment.paidThisPeriod ? 'checkbox-marked' : 'checkbox-blank-outline'}
      selected={payment.paidThisPeriod}
      onPress={() => onChange({ ...payment, paidThisPeriod: !payment.paidThisPeriod })}
    />
  </Card>
);

export const FixedPaymentsStep = ({ draft, update, errors }: StepProps) => {
  const payments = draft.fixedPayments ?? [];
  const setPayments = (next: DraftFixedPayment[]) => update({ fixedPayments: next });
  const add = (name = '') =>
    setPayments([...payments, { name, amountCents: 0, dueDay: 0, categoryName: 'Servicios', paidThisPeriod: false }]);
  const optional = draft.expenseStyle === 'FLUCTUANTES';
  return (
    <>
      <Question
        title={optional ? '¿Tienes pagos fijos? (opcional)' : 'Tus pagos fijos'}
        help="Los que se repiten cada mes. Guardamos su dinero."
      />
      {payments.map((p, i) => (
        <PaymentRow
          key={i}
          payment={p}
          index={i}
          errors={errors}
          onChange={(next) => setPayments(payments.map((x, j) => (j === i ? next : x)))}
          onRemove={() => setPayments(payments.filter((_, j) => j !== i))}
        />
      ))}
      <AppText variant="label">Agregar</AppText>
      <Wrap>
        {QUICK_PAYMENTS.map((name) => (
          <Chip key={name} label={name} icon="plus" selected={false} onPress={() => add(name)} />
        ))}
      </Wrap>
      <Button label="Otro pago" kind="secondary" icon="plus" onPress={() => add()} />
      {payments.length === 0 && <Note>¿Ninguno? Continúa.</Note>}
    </>
  );
};

const CushionField = ({ draft, update, errors, today }: StepProps) => {
  const s = setupSuggestions(draft, today);
  const origin = {
    PORCENTAJE_SUELDO: ' (5 % de tu ingreso)',
    PORCENTAJE_PROMEDIO: ' (10 % de tu promedio)',
    MONTO_BASE: '',
  }[s.cushionExplanation];
  return (
    <CentsInput
      label="Colchón para imprevistos"
      cents={draft.cushionCents ?? s.cushionCents}
      onCents={(c) => update({ cushionCents: c ?? undefined })}
      error={errorFor(errors, 'colchon')}
      hint={`Sugerido: ${formatMoney(s.cushionCents)}${origin}.`}
    />
  );
};

export const CushionStep = (props: StepProps) => (
  <>
    <Question title="Colchón para imprevistos" help="Dinero aparte para emergencias." />
    <CushionField {...props} />
  </>
);

export const EstimatesStep = (props: StepProps) => {
  const { draft, update, errors, today } = props;
  const s = setupSuggestions(draft, today);
  const estimates = draft.categoryEstimates ?? {};
  return (
    <>
      <Question title="Gasto por categoría" help="Lo que gastas al mes en cada una." />
      <Note>Sugerido según tus {formatMoney(Math.max(0, s.freeMonthlyCents))} libres al mes. Ajústalo.</Note>
      {DEFAULT_CATEGORIES.map((c) => (
        <CentsInput
          key={c.name}
          label={c.name}
          cents={estimates[c.name] ?? s.categoryBudgets[c.name]}
          onCents={(cents) => update({ categoryEstimates: { ...s.categoryBudgets, ...estimates, [c.name]: cents ?? 0 } })}
          error={errors.estimados && estimates[c.name] === -1 ? errorFor(errors, 'estimados') : undefined}
        />
      ))}
      <View style={{ height: space.sm }} />
      <CushionField {...props} />
    </>
  );
};

export const BalanceStep = ({ draft, update, errors }: StepProps) => (
  <>
    <Question title="¿Cuánto tienes hoy?" help="Efectivo, cuentas y Yape/Plin." />
    <CentsInput label="Saldo actual" cents={draft.openingBalanceCents} onCents={(c) => update({ openingBalanceCents: c ?? undefined })} error={errorFor(errors, 'saldo')} />
  </>
);

export const SavingsStep = ({ draft, update, errors, today }: StepProps) => {
  const income = referenceMonthlyIncome(draft, today);
  const goal = draft.savings ?? { mode: 'PORCENTAJE' as const, value: 1_000 };
  const synced = syncSavings(goal.mode === 'PORCENTAJE' ? { percent: goal.value } : { amountCents: goal.value }, income);
  return (
    <>
      <Question title="Meta de ahorro mensual" help="En % o en soles." />
      <Choice
        options={[{ value: 'PORCENTAJE', label: 'En %' }, { value: 'MONTO', label: 'En S/' }] as const}
        value={goal.mode}
        onChange={(mode) => update({ savings: { mode, value: mode === 'PORCENTAJE' ? synced.percent : synced.amountCents } })}
      />
      {goal.mode === 'PORCENTAJE' ? (
        <TextField
          key="pct"
          label="Porcentaje"
          keyboardType="decimal-pad"
          defaultValue={String(goal.value / 100)}
          onChangeText={(t) => update({ savings: { mode: 'PORCENTAJE', value: Math.round(Number(t.replace(',', '.')) * 100) } })}
          error={errorFor(errors, 'meta')}
        />
      ) : (
        <CentsInput key="monto" label="Monto al mes" cents={goal.value} onCents={(c) => update({ savings: { mode: 'MONTO', value: c ?? -1 } })} error={errorFor(errors, 'meta')} />
      )}
      <Card>
        <AppText variant="heading" money>
          {formatPercent(synced.percent)} = {formatMoney(synced.amountCents)} al mes
        </AppText>
      </Card>
    </>
  );
};
