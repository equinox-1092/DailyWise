import { proposeAdjustments } from '@/app/features/budget/domain/daily-budget';
import type { SetupStep } from '@/app/features/onboarding/domain/setup-draft';
import { previewSetup } from '@/app/features/onboarding/domain/setup-preview';
import { StatusPill } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Row } from '@/app/shared/presentation/components/primitives';
import { BudgetBreakdown } from '@/app/features/budget/presentation/budget-breakdown';
import { formatDate, formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { Note, Question, type StepProps } from './step-kit';

const FREQ_LABEL = { SEMANAL: 'semanal', QUINCENAL: 'quincenal', MENSUAL: 'mensual' };

const SummaryLine = ({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) => (
  <Row style={{ justifyContent: 'space-between' }}>
    <AppText muted style={{ flex: 1 }}>
      {label}
    </AppText>
    <AppText variant="label" money style={{ flexShrink: 1, textAlign: 'right' }}>
      {value}
    </AppText>
    <Button label="Editar" kind="ghost" onPress={onEdit} />
  </Row>
);

/** Resumen editable: perfil, presupuesto diario resultante, cómo se calculó y ajustes si no alcanza. */
export const SummaryStep = ({
  draft,
  update,
  today,
  goTo,
  editing,
}: StepProps & { goTo: (step: SetupStep) => void; editing: boolean }) => {
  const c = useTheme();
  const { budget, monthlySavingsCents, freeMonthlyCents } = previewSetup(draft, today);
  const adjustments = proposeAdjustments(budget);
  const isFixed = draft.incomeType === 'FIJO';
  const income = draft.fixedIncome;
  const savingsLabel = isFixed
    ? `${formatMoney(monthlySavingsCents)} al mes`
    : `${formatPercent(draft.variableIncome?.savingsPercent ?? 0)} de cada ingreso`;

  return (
    <>
      <Question title="Tu resumen" />
      <Card>
        <SummaryLine label="Ingreso" value={isFixed ? 'Fijo' : 'Variable'} onEdit={() => goTo('TIPO_INGRESO')} />
        <SummaryLine label="Gastos" value={draft.expenseStyle === 'FIJOS' ? 'Mayormente fijos' : 'Fluctuantes'} onEdit={() => goTo('TIPO_GASTO')} />
        {isFixed && income?.amountCents && income.frequency ? (
          <SummaryLine
            label="Cobro"
            value={`${formatMoney(income.amountCents)} ${FREQ_LABEL[income.frequency]}, próximo ${formatDate(income.nextPayDate ?? today)}`}
            onEdit={() => goTo('INGRESO_FIJO')}
          />
        ) : null}
        {!isFixed && (
          <SummaryLine label="Disponible hoy" value={formatMoney(draft.variableIncome?.availableCents ?? 0)} onEdit={() => goTo('INGRESO_VARIABLE')} />
        )}
        <SummaryLine label="Ahorro" value={savingsLabel} onEdit={() => goTo(isFixed ? 'META' : 'INGRESO_VARIABLE')} />
      </Card>

      {editing ? (
        <Note>Se aplica desde hoy. Tu historial no cambia.</Note>
      ) : (
      <>
      <Card>
        <AppText variant="label" muted>
          Podrás gastar hoy
        </AppText>
        <AppText variant="display" money>
          {formatMoney(budget.budgetCents)}
        </AppText>
        {budget.shortfallCents > 0 ? (
          <StatusPill light="ROJO" text={`Te faltan ${formatMoney(budget.shortfallCents)}`} />
        ) : (
          <StatusPill light="VERDE" text="Tu plan alcanza" />
        )}
        <BudgetBreakdown budget={budget} />
      </Card>

      {adjustments.length > 0 && (
        <Card style={{ borderColor: c.bad }}>
          <AppText variant="heading">No alcanza</AppText>
          <Note>Prueba uno de estos ajustes.</Note>
          {adjustments.map((a) => {
            if (a.kind === 'REDUCIR_COLCHON') {
              const cushion = draft.cushionCents ?? 0;
              return (
                <Button
                  key={a.kind}
                  kind="secondary"
                  label={`Bajar el colchón a ${formatMoney(cushion - a.byCents)}`}
                  onPress={() => update({ cushionCents: cushion - a.byCents })}
                />
              );
            }
            if (a.kind === 'POSPONER_AHORRO') {
              return <Note key={a.kind}>Ahorra hasta {formatMoney(a.byCents)} menos este mes.</Note>;
            }
            return (
              <Button key={a.kind} kind="secondary" label="Revisar pagos fijos" onPress={() => goTo('PAGOS_FIJOS')} />
            );
          })}
        </Card>
      )}
      {freeMonthlyCents < 0 && (
        <Card style={{ borderColor: c.warn }}>
          <AppText variant="heading">Tu ingreso no cubre todo</AppText>
          <Note>Faltan {formatMoney(-freeMonthlyCents)} al mes. Baja tu meta o tus pagos fijos.</Note>
        </Card>
      )}
      </>
      )}
    </>
  );
};
