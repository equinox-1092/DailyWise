import { View } from 'react-native';
import { proposeAdjustments } from '@/app/features/budget/domain/daily-budget';
import { BudgetBreakdown } from '@/app/features/budget/presentation/budget-breakdown';
import type { SetupStep } from '@/app/features/onboarding/domain/setup-draft';
import { previewSetup } from '@/app/features/onboarding/domain/setup-preview';
import { msg, t } from '@/app/shared/i18n';
import { Notice } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, ListGroup, ListRow } from '@/app/shared/presentation/components/primitives';
import { formatDate, formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { Note, Question, type StepProps } from './step-kit';

const FREQ_LABEL = { SEMANAL: msg('Semanal'), QUINCENAL: msg('Quincenal'), MENSUAL: msg('Mensual') };

/** Presupuesto diario resultante, cómo se calculó, ajustes si no alcanza y las respuestas para corregirlas. */
export const SummaryStep = ({ draft, update, today, goTo }: StepProps & { goTo: (step: SetupStep) => void }) => {
  const c = useTheme();
  const { budget, monthlySavingsCents, freeMonthlyCents } = previewSetup(draft, today);
  const adjustments = proposeAdjustments(budget);
  const isFixed = draft.incomeType === 'FIJO';
  const income = draft.fixedIncome;
  const savings = isFixed
    ? t('{amount} al mes', { amount: formatMoney(monthlySavingsCents) })
    : t('{percent} de cada ingreso', { percent: formatPercent(draft.variableIncome?.savingsPercent ?? 0) });

  return (
    <>
      <Question title={t('Tu presupuesto de hoy')} />
      <Card tone="primary">
        <View>
          <AppText color={c.onPrimarySoft}>{t('Podrás gastar hoy')}</AppText>
          <AppText variant="display" money color={c.onPrimarySoft}>
            {formatMoney(budget.budgetCents)}
          </AppText>
        </View>
      </Card>
      {budget.shortfallCents > 0 && <Notice tone="bad" icon="alert-outline" text={t('Te faltan {amount}', { amount: formatMoney(budget.shortfallCents) })} />}
      <Card>
        <BudgetBreakdown budget={budget} />
      </Card>

      {adjustments.length > 0 && (
        <Card>
          <AppText variant="heading">{t('No alcanza')}</AppText>
          <Note>{t('Prueba uno de estos ajustes.')}</Note>
          {adjustments.map((a) => {
            if (a.kind === 'REDUCIR_COLCHON') {
              const cushion = (draft.cushionCents ?? 0) - a.byCents;
              return (
                <Button
                  key={a.kind}
                  kind="secondary"
                  label={t('Bajar el colchón a {amount}', { amount: formatMoney(cushion) })}
                  onPress={() => update({ cushionCents: cushion })}
                />
              );
            }
            if (a.kind === 'POSPONER_AHORRO') return <Note key={a.kind}>{t('Ahorra hasta {amount} menos este mes.', { amount: formatMoney(a.byCents) })}</Note>;
            return <Button key={a.kind} kind="secondary" label={t('Revisar pagos fijos')} onPress={() => goTo('PAGOS_FIJOS')} />;
          })}
        </Card>
      )}
      {freeMonthlyCents < 0 && (
        <Notice
          tone="warn"
          icon="alert-outline"
          text={t('Tu ingreso no cubre todo. Faltan {amount} al mes: baja tu meta o tus pagos fijos.', { amount: formatMoney(-freeMonthlyCents) })}
        />
      )}

      <ListGroup title={t('Tus respuestas (toca para cambiar)')}>
        <ListRow title={t('Ingreso')} value={isFixed ? t('Fijo') : t('Variable')} onPress={() => goTo('TIPO_INGRESO')} />
        <ListRow title={t('Gastos')} value={draft.expenseStyle === 'FIJOS' ? t('Mayormente fijos') : t('Fluctuantes')} onPress={() => goTo('TIPO_GASTO')} />
        {isFixed && income?.amountCents && income.frequency && (
          <ListRow
            title={t('Cobro')}
            detail={t('Próximo: {date}', { date: formatDate(income.nextPayDate ?? today) })}
            value={`${formatMoney(income.amountCents)}, ${t(FREQ_LABEL[income.frequency]).toLowerCase()}`}
            onPress={() => goTo('INGRESO_FIJO')}
          />
        )}
        {!isFixed && <ListRow title={t('Dinero disponible')} value={formatMoney(draft.variableIncome?.availableCents ?? 0)} onPress={() => goTo('INGRESO_VARIABLE')} />}
        <ListRow title={t('Ahorro')} value={savings} onPress={() => goTo(isFixed ? 'META' : 'INGRESO_VARIABLE')} />
      </ListGroup>
    </>
  );
};
