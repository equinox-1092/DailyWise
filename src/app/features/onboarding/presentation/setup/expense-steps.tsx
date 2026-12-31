import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { syncSavings } from '@/app/features/budget/domain/savings';
import { DEFAULT_CATEGORIES } from '@/app/features/categories/domain/category';
import { maxLimit, totalLeft } from '@/app/features/categories/domain/limits';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import { FIXED_NAME_MAX } from '@/app/features/fixed-payments/domain/fixed-payment';
import { type DraftFixedPayment, MAX_SAVINGS, validateStep } from '@/app/features/onboarding/domain/setup-draft';
import { referenceMonthlyIncome, setupSuggestions } from '@/app/features/onboarding/domain/setup-preview';
import { nonNegativeError } from '@/app/shared/domain/money';
import { msg, t } from '@/app/shared/i18n';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { DayField, monthDayText } from '@/app/shared/presentation/components/date-wheel';
import { Notice, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput, Choice, NumberField, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, Chip, ListGroup, ListRow, Wrap } from '@/app/shared/presentation/components/primitives';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { errorFor, Question, type StepProps } from './step-kit';

const QUICK = [
  { name: msg('Alquiler'), icon: 'home-city-outline' },
  { name: msg('Luz'), icon: 'lightning-bolt-outline' },
  { name: msg('Agua'), icon: 'water-outline' },
  { name: msg('Internet'), icon: 'wifi' },
  { name: msg('Celular'), icon: 'cellphone' },
];
const iconOf = (name: string) => QUICK.find((q) => t(q.name) === name)?.icon ?? 'calendar-sync-outline';

/** Lo que se paga cada mes. Tocar una sugerencia pide solo el monto y el día. */
export const PaymentsPage = ({ draft, update, today }: StepProps) => {
  const payments = draft.fixedPayments ?? [];
  const [editing, setEditing] = useState<{ index: number; payment: DraftFixedPayment } | null>(null);
  const [errors, setErrors] = useState<StepProps['errors']>({});
  const open = (index: number, payment: DraftFixedPayment) => {
    setErrors({});
    setEditing({ index, payment });
  };
  const add = (name = '') => open(payments.length, { name, amountCents: 0, dueDay: 0, categoryName: 'Servicios', paidThisPeriod: false });
  const change = (patch: Partial<DraftFixedPayment>) => {
    setErrors({});
    setEditing((e) => e && { ...e, payment: { ...e.payment, ...patch } });
  };
  const save = () => {
    if (!editing) return;
    const found = validateStep('PAGOS_FIJOS', { fixedPayments: [editing.payment] }, today);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    update({ fixedPayments: [...payments.slice(0, editing.index), editing.payment, ...payments.slice(editing.index + 1)] });
    setEditing(null);
  };
  const remove = () => {
    if (editing) update({ fixedPayments: payments.filter((_, i) => i !== editing.index) });
    setEditing(null);
  };
  const p = editing?.payment;
  return (
    <>
      <Question title={t('¿Qué pagas siempre?')} help={t('Lo separamos para que no lo gastes sin querer')} />
      {payments.length > 0 && (
        <ListGroup>
          {payments.map((x, i) => (
            <ListRow
              key={i}
              icon={iconOf(x.name)}
              title={x.name}
              detail={x.paidThisPeriod ? t('{day}, ya pagado este mes', { day: monthDayText(x.dueDay) }) : monthDayText(x.dueDay)}
              value={formatMoney(x.amountCents)}
              onPress={() => open(i, x)}
            />
          ))}
        </ListGroup>
      )}
      <Wrap>
        {QUICK.filter((q) => !payments.some((x) => x.name === t(q.name))).map((q) => (
          <Chip key={q.name} accessibilityRole="button" label={t(q.name)} icon="plus" selected={false} onPress={() => add(t(q.name))} />
        ))}
        <Chip accessibilityRole="button" label={t('Otro')} icon="plus" selected={false} onPress={() => add()} />
      </Wrap>
      <Sheet full visible={editing !== null} onClose={() => setEditing(null)} title={t('Pago fijo')}>
        {p && (
          <>
            <TextField icon="pencil-outline" label={t('Nombre')} value={p.name} onChangeText={(name) => change({ name })} error={errorFor(errors, 'pago.0.nombre')} maxLength={FIXED_NAME_MAX} />
            <CentsInput label={t('Monto')} cents={p.amountCents || null} onCents={(c) => change({ amountCents: c ?? 0 })} error={errorFor(errors, 'pago.0.monto')} />
            <DayField label={t('¿Qué día se paga?')} title={t('¿Qué día se paga?')} value={p.dueDay} onDay={(dueDay) => change({ dueDay })} error={errorFor(errors, 'pago.0.vencimiento')} />
            <AppText variant="label">{t('Categoría')}</AppText>
            <Choice options={DEFAULT_CATEGORIES.map((c) => ({ value: c.name, label: categoryLabel(c.name), icon: c.icon }))} value={p.categoryName} onChange={(categoryName) => change({ categoryName })} />
            <Card style={s.flush}>
              <ToggleRow icon="check-circle-outline" title={t('Ya lo pagué este mes')} value={p.paidThisPeriod} onChange={(paidThisPeriod) => change({ paidThisPeriod })} />
            </Card>
            <View style={{ flex: 1 }} />
            <Button label={t('Guardar')} icon="check" onPress={save} />
            {editing.index < payments.length && <Button label={t('Eliminar pago fijo')} kind="dangerGhost" onPress={remove} />}
          </>
        )}
      </Sheet>
    </>
  );
};

/** Dinero apartado para imprevistos. Con el monto que se sugiere, según el ingreso. */
export const CushionField = ({ draft, update, errors, today }: StepProps) => {
  const { cushionCents } = setupSuggestions(draft, today);
  return (
    <CentsInput
      label={t('Monto')}
      cents={draft.cushionCents ?? cushionCents}
      onCents={(c) => update({ cushionCents: c ?? undefined })}
      error={errorFor(errors, 'colchon')}
      hint={t('Te sugerimos {amount}', { amount: formatMoney(cushionCents) })}
    />
  );
};

/** Límite de cada categoría, con el dinero libre repartido como punto de partida. */
export const EstimateFields = ({ draft, update, errors, today }: StepProps) => {
  const s = setupSuggestions(draft, today);
  const estimates = draft.categoryEstimates ?? {};
  const rows = DEFAULT_CATEGORIES.map((c, id) => ({ id, name: c.name, monthlyBudgetCents: estimates[c.name] ?? s.categoryBudgets[c.name], spentCents: 0 }));
  const over = totalLeft(rows) - s.assignable.maxCents;
  return (
    <>
      <AppText muted>{t('Repartimos los {amount} que tienes libres este mes, sin tu ahorro ni tus pagos fijos', { amount: formatMoney(s.spreadCents) })}</AppText>
      {over > 0 && <Notice tone="warn" icon="alert-outline" text={t('Asignaste {amount} que no tienes', { amount: formatMoney(over) })} />}
      {DEFAULT_CATEGORIES.map((c, id) => (
        <CentsInput
          key={c.name}
          label={categoryLabel(c.name)}
          cents={rows[id].monthlyBudgetCents}
          max={maxLimit(rows, id, s.assignable.maxCents)}
          onCents={(cents) => update({ categoryEstimates: { ...s.categoryBudgets, ...estimates, [c.name]: cents ?? 0 } })}
          error={errors.estimados && nonNegativeError(estimates[c.name] ?? 0) ? errorFor(errors, 'estimados') : undefined}
        />
      ))}
    </>
  );
};

/** Cuánto ahorrar al mes, en porcentaje o en soles. */
export const SavingsFields = ({ draft, update, errors, today }: StepProps) => {
  const income = referenceMonthlyIncome(draft, today);
  const goal = draft.savings ?? { mode: 'PORCENTAJE' as const, value: 1_000 };
  const value = Math.max(0, goal.value); // -1 marca un campo inválido
  const synced = syncSavings(goal.mode === 'PORCENTAJE' ? { percent: value } : { amountCents: value }, income);
  return (
    <>
      <SegmentedControl
        options={[
          { value: 'PORCENTAJE', label: '%' },
          { value: 'MONTO', label: 'S/' },
        ]}
        value={goal.mode}
        onChange={(mode) => update({ savings: { mode, value: mode === 'PORCENTAJE' ? synced.percent : synced.amountCents } })}
      />
      {goal.mode === 'PORCENTAJE' ? (
        <NumberField
          key="pct"
          unit="%"
          max={MAX_SAVINGS}
          label={t('Porcentaje')}
          value={goal.value}
          onValue={(v) => update({ savings: { mode: 'PORCENTAJE', value: v ?? -1 } })}
          error={errorFor(errors, 'meta')}
          hint={t('Son {amount} al mes', { amount: formatMoney(synced.amountCents) })}
        />
      ) : (
        <CentsInput
          key="monto"
          label={t('Monto al mes')}
          cents={goal.value}
          onCents={(c) => update({ savings: { mode: 'MONTO', value: c ?? -1 } })}
          error={errorFor(errors, 'meta')}
          hint={t('Es el {percent} de tu ingreso', { percent: formatPercent(synced.percent) })}
        />
      )}
    </>
  );
};

/** Cómo son los gastos: cambia cómo se cuida el presupuesto del día. */
export const StyleField = ({ draft, update }: Pick<StepProps, 'draft' | 'update'>) => (
  <ListGroup>
    {([
      ['FIJOS', t('Gastos fijos'), t('Casi todo se repite: alquiler, servicios, cuotas')],
      ['FLUCTUANTES', t('Gastos fluctuantes'), t('Cambian cada mes: comida, salidas, compras')],
    ] as const).map(([value, title, detail]) => (
      <ListRow key={value} title={title} detail={detail} checked={draft.expenseStyle === value} onPress={() => update({ expenseStyle: value })} />
    ))}
  </ListGroup>
);

const s = StyleSheet.create({ flush: { padding: 0 } });
