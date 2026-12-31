import { useState } from 'react';
import { View } from 'react-native';
import { proposeAdjustments } from '@/app/features/budget/domain/daily-budget';
import { BreakdownSheet } from '@/app/features/budget/presentation/budget-breakdown';
import type { SetupDraft, SetupPage } from '@/app/features/onboarding/domain/setup-draft';
import { previewSetup } from '@/app/features/onboarding/domain/setup-preview';
import { t } from '@/app/shared/i18n';
import { BigAmount, DayRing } from '@/app/shared/presentation/components/day-ring';
import { Notice, Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Icon, ListGroup, ListRow, Press, Row } from '@/app/shared/presentation/components/primitives';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { CushionField, EstimateFields, SavingsFields, StyleField } from './expense-steps';
import type { StepProps } from './step-kit';

type Edit = 'ahorro' | 'imprevistos' | 'limites' | 'gastos';

/** El resultado: cuánto se puede gastar hoy. Lo que la app sugirió queda debajo, a un toque de cambiarse. */
export const NumberPage = ({ answers, draft, update, errors, today, goTo }: StepProps & { /** Solo lo que la persona respondió: lo demás en `draft` es sugerido. */ answers: SetupDraft; goTo: (page: SetupPage) => void }) => {
  const c = useTheme();
  const [edit, setEdit] = useState<Edit | null>(null);
  const [how, setHow] = useState(false);
  const { budget, savingsGapCents, monthlySavingsCents, freeMonthlyCents } = previewSetup(draft, today);
  const variable = draft.incomeType === 'VARIABLE';
  const short = budget.shortfallCents > 0;
  const suggested = (value: unknown) => (value === undefined ? t('Sugerido') : undefined);
  const props = { draft, update, errors, today };
  const adjustments = proposeAdjustments(budget, savingsGapCents);
  const amount = formatMoney(budget.budgetCents);
  return (
    <>
      <Press
        accessibilityLabel={t('Hoy puedes gastar {amount}. Ver cómo se calcula', { amount })}
        onPress={() => setHow(true)}
        style={{ alignSelf: 'center', paddingTop: space.sm }}
      >
        <DayRing size={284} ratio={adjustments.length > 0 ? 0 : 1} head={false}>
          <AppText muted>{t('Hoy puedes gastar')}</AppText>
          <BigAmount text={amount} width={220} />
          <Row gap={space.xs + 2}>
            <AppText variant="note" muted>
              {short ? t('Te faltan {amount}', { amount: formatMoney(budget.shortfallCents) }) : savingsGapCents > 0 ? t('Todo es para tu ahorro') : t('Cómo se calcula')}
            </AppText>
            <Icon name="information-outline" size={18} color={c.textMuted} />
          </Row>
        </DayRing>
      </Press>
      <AppText variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>
        {adjustments.length > 0 ? t('Ajusta algo y listo') : t('Cada mañana te damos uno nuevo')}
      </AppText>

      {adjustments.length > 0 && (
        <ListGroup title={t('Elige lo que te sea más fácil')}>
          {adjustments.map((a) => {
            if (a.kind === 'REDUCIR_COLCHON') {
              const cushionCents = (draft.cushionCents ?? 0) - a.byCents;
              return <ListRow key={a.kind} icon="shield-check-outline" title={t('Bajar imprevistos')} detail={t('De {from} a {to}', { from: formatMoney(draft.cushionCents ?? 0), to: formatMoney(cushionCents) })} onPress={() => update({ cushionCents })} />;
            }
            if (a.kind === 'POSPONER_AHORRO') return <ListRow key={a.kind} icon="piggy-bank-outline" title={t('Ahorrar {amount} menos', { amount: formatMoney(a.byCents) })} onPress={() => setEdit('ahorro')} />;
            return <ListRow key={a.kind} icon="calendar-sync-outline" title={t('Revisar pagos fijos')} onPress={() => goTo('PAGOS')} />;
          })}
        </ListGroup>
      )}
      {freeMonthlyCents < 0 && <Notice tone="warn" icon="alert-outline" text={t('Tu ingreso no cubre todo. Faltan {amount} al mes: baja tu ahorro o tus pagos fijos.', { amount: formatMoney(-freeMonthlyCents) })} />}

      <ListGroup>
        <ListRow
          icon="piggy-bank-outline"
          title={t('Ahorro')}
          detail={suggested(variable ? answers.variableIncome?.savingsPercent : answers.savings)}
          value={variable ? t('{percent} de cada ingreso', { percent: formatPercent(draft.variableIncome?.savingsPercent ?? 0) }) : t('{amount} al mes', { amount: formatMoney(monthlySavingsCents) })}
          onPress={() => (variable ? goTo('INGRESO') : setEdit('ahorro'))}
        />
        <ListRow icon="shield-check-outline" title={t('Para imprevistos')} detail={suggested(answers.cushionCents)} value={formatMoney(draft.cushionCents ?? 0)} onPress={() => setEdit('imprevistos')} />
        <ListRow icon="tune-variant" title={t('Límites por categoría')} detail={suggested(answers.categoryEstimates)} onPress={() => setEdit('limites')} />
        <ListRow icon="repeat" title={t('Tus gastos')} detail={suggested(answers.expenseStyle)} value={draft.expenseStyle === 'FIJOS' ? t('Fijos') : t('Fluctuantes')} onPress={() => setEdit('gastos')} />
      </ListGroup>

      <BreakdownSheet budget={budget} savedCents={draft.alreadySavedCents ?? 0} visible={how} onClose={() => setHow(false)} />
      <Sheet
        visible={edit !== null}
        full={edit === 'limites'}
        onClose={() => setEdit(null)}
        title={edit === 'ahorro' ? t('Ahorro del mes') : edit === 'imprevistos' ? t('Para imprevistos') : edit === 'limites' ? t('Límites por categoría') : t('¿Cómo son tus gastos?')}
      >
        {edit === 'ahorro' && <SavingsFields {...props} />}
        {edit === 'imprevistos' && (
          <>
            <AppText muted>{t('Un colchón que no cuenta como dinero para gastar')}</AppText>
            <CushionField {...props} />
          </>
        )}
        {edit === 'limites' && <EstimateFields {...props} />}
        {edit === 'gastos' && <StyleField {...props} />}
        <View>
          <Button label={t('Listo')} icon="check" onPress={() => setEdit(null)} />
        </View>
      </Sheet>
    </>
  );
};
