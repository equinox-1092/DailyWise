import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import { msg, t } from '@/app/shared/i18n';
import { View } from 'react-native';
import { syncSavings } from '@/app/features/budget/domain/savings';
import { DEFAULT_CATEGORIES } from '@/app/features/categories/domain/category';
import { FIXED_NAME_MAX } from '@/app/features/fixed-payments/domain/fixed-payment';
import { nonNegativeError, parsePercentInput } from '@/app/shared/domain/money';
import type { DraftFixedPayment } from '@/app/features/onboarding/domain/setup-draft';
import { referenceMonthlyIncome, setupSuggestions } from '@/app/features/onboarding/domain/setup-preview';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { Checkbox, Choice, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, Chip, IconButton, Row, Wrap } from '@/app/shared/presentation/components/primitives';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { CentsInput, errorFor, Note, Question, type StepProps } from './step-kit';

const QUICK_PAYMENTS = [msg('Alquiler'), msg('Luz'), msg('Agua'), msg('Internet'), msg('Celular')];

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
      <AppText variant="heading">{t('Pago {n}', { n: index + 1 })}</AppText>
      <IconButton icon="trash-can-outline" label={t('Quitar pago {n}', { n: index + 1 })} onPress={onRemove} />
    </Row>
    <TextField label={t('Nombre')} value={payment.name} onChangeText={(name) => onChange({ ...payment, name })} error={errorFor(errors, `pago.${index}.nombre`)} maxLength={FIXED_NAME_MAX} />
    <CentsInput label={t('Monto')} cents={payment.amountCents || null} onCents={(c) => onChange({ ...payment, amountCents: c ?? 0 })} error={errorFor(errors, `pago.${index}.monto`)} />
    <TextField
      label={t('Día de vencimiento')}
      keyboardType="number-pad"
      defaultValue={payment.dueDay ? String(payment.dueDay) : ''}
      onChangeText={(text) => onChange({ ...payment, dueDay: Number(text) || 0 })}
      error={errorFor(errors, `pago.${index}.vencimiento`)}
      hint={t('1 a 31. 31 = fin de mes.')}
    />
    <AppText variant="label">{t('Categoría')}</AppText>
    <Choice
      options={DEFAULT_CATEGORIES.map((c) => ({ value: c.name, label: categoryLabel(c.name), icon: c.icon }))}
      value={payment.categoryName}
      onChange={(categoryName) => onChange({ ...payment, categoryName })}
    />
    <Checkbox label={t('Ya lo pagué este mes')} checked={payment.paidThisPeriod} onChange={(paidThisPeriod) => onChange({ ...payment, paidThisPeriod })} />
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
        title={optional ? t('¿Tienes pagos fijos? (opcional)') : t('Tus pagos fijos')}
        help={t('Los que se repiten cada mes. Guardamos su dinero.')}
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
      <AppText variant="label">{t('Agregar')}</AppText>
      <Wrap>
        {QUICK_PAYMENTS.map((name) => (
          <Chip key={name} label={t(name)} icon="plus" selected={false} onPress={() => add(t(name))} />
        ))}
      </Wrap>
      <Button label={t('Otro pago')} kind="secondary" icon="plus" onPress={() => add()} />
      {payments.length === 0 && <Note>{t('¿Ninguno? Continúa.')}</Note>}
    </>
  );
};

export const CushionField = ({ draft, update, errors, today }: StepProps) => {
  const s = setupSuggestions(draft, today);
  const origin = {
    PORCENTAJE_SUELDO: ` ${t('(5 % de tu ingreso)')}`,
    PORCENTAJE_PROMEDIO: ` ${t('(10 % de tu promedio)')}`,
    MONTO_BASE: '',
  }[s.cushionExplanation];
  return (
    <CentsInput
      label={t('Colchón para imprevistos')}
      cents={draft.cushionCents ?? s.cushionCents}
      onCents={(c) => update({ cushionCents: c ?? undefined })}
      error={errorFor(errors, 'colchon')}
      hint={`${t('Sugerido: {amount}', { amount: formatMoney(s.cushionCents) })}${origin}.`}
    />
  );
};

export const CushionStep = (props: StepProps) => (
  <>
    <Question title={t('Colchón para imprevistos')} help={t('Dinero aparte para emergencias.')} />
    <CushionField {...props} />
  </>
);

export const EstimatesStep = (props: StepProps) => {
  const { draft, update, errors, today } = props;
  const s = setupSuggestions(draft, today);
  const estimates = draft.categoryEstimates ?? {};
  return (
    <>
      <Question title={t('Gasto por categoría')} help={t('Lo que gastas al mes en cada una.')} />
      <Note>{t('Sugerido según tus {amount} libres al mes. Ajústalo.', { amount: formatMoney(Math.max(0, s.freeMonthlyCents)) })}</Note>
      {DEFAULT_CATEGORIES.map((c) => (
        <CentsInput
          key={c.name}
          label={categoryLabel(c.name)}
          cents={estimates[c.name] ?? s.categoryBudgets[c.name]}
          onCents={(cents) => update({ categoryEstimates: { ...s.categoryBudgets, ...estimates, [c.name]: cents ?? 0 } })}
          error={errors.estimados && nonNegativeError(estimates[c.name] ?? 0) ? errorFor(errors, 'estimados') : undefined}
        />
      ))}
      <View style={{ height: space.sm }} />
      <CushionField {...props} />
    </>
  );
};

export const BalanceStep = ({ draft, update, errors }: StepProps) => (
  <>
    <Question title={t('¿Cuánto tienes hoy?')} help={t('Efectivo, cuentas y Yape/Plin.')} />
    <CentsInput label={t('Saldo actual')} cents={draft.openingBalanceCents} onCents={(c) => update({ openingBalanceCents: c ?? undefined })} error={errorFor(errors, 'saldo')} />
  </>
);

export const SavingsStep = ({ draft, update, errors, today }: StepProps) => {
  const c = useTheme();
  const income = referenceMonthlyIncome(draft, today);
  const goal = draft.savings ?? { mode: 'PORCENTAJE' as const, value: 1_000 };
  const value = Math.max(0, goal.value); // -1 marca un campo inválido
  const synced = syncSavings(goal.mode === 'PORCENTAJE' ? { percent: value } : { amountCents: value }, income);
  return (
    <>
      <Question title={t('Meta de ahorro mensual')} help={t('En % o en soles.')} />
      <SegmentedControl
        solid
        options={[
          { value: 'PORCENTAJE', label: '%' },
          { value: 'MONTO', label: 'S/' },
        ]}
        value={goal.mode}
        onChange={(mode) => update({ savings: { mode, value: mode === 'PORCENTAJE' ? synced.percent : synced.amountCents } })}
      />
      {goal.mode === 'PORCENTAJE' ? (
        <TextField
          key="pct"
          label={t('Porcentaje')}
          keyboardType="decimal-pad"
          defaultValue={String(value / 100)}
          onChangeText={(text) => update({ savings: { mode: 'PORCENTAJE', value: parsePercentInput(text) ?? -1 } })}
          error={errorFor(errors, 'meta')}
        />
      ) : (
        <CentsInput key="monto" label={t('Monto al mes')} cents={goal.value} onCents={(c) => update({ savings: { mode: 'MONTO', value: c ?? -1 } })} error={errorFor(errors, 'meta')} />
      )}
      <Card tone="primary">
        <AppText variant="heading" money color={c.onPrimarySoft}>
          {t('{percent} = {amount} al mes', { percent: formatPercent(synced.percent), amount: formatMoney(synced.amountCents) })}
        </AppText>
      </Card>
    </>
  );
};
