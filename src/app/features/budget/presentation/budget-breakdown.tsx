import { View } from 'react-native';
import type { DailyBudget } from '@/app/features/budget/domain/daily-budget';
import { msg, t } from '@/app/shared/i18n';
import { daysText, formatDate, formatMoney } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { AppText, Row } from '@/app/shared/presentation/components/primitives';

const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <Row style={{ justifyContent: 'space-between' }}>
    <AppText variant={strong ? 'heading' : 'body'} muted={!strong} style={{ flex: 1 }}>
      {label}
    </AppText>
    <AppText variant={strong ? 'heading' : 'body'} money>
      {value}
    </AppText>
  </Row>
);

const REASON = {
  PROXIMO_COBRO: msg('hasta el día anterior a tu próximo cobro'),
  COBRO_ESTIMADO: msg('hasta el día anterior a tu cobro estimado'),
  FIN_DE_MES: msg('hasta fin de mes'),
};

/** "¿Cómo se calculó?" con los números del usuario. */
export const BudgetBreakdown = ({ budget }: { budget: DailyBudget }) => {
  const c = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <Line label={t('Dinero disponible')} value={formatMoney(budget.availableCents)} />
      <Line label={t('− Ahorro por apartar')} value={formatMoney(budget.pendingSavingsCents)} />
      <Line label={t('− Pagos fijos pendientes')} value={formatMoney(budget.pendingFixedCents)} />
      <Line label={t('− Colchón')} value={formatMoney(budget.cushionCents)} />
      <View style={{ height: 1, backgroundColor: c.border }} />
      <Line label={t('= Libre para gastar')} value={formatMoney(budget.freeCents)} strong />
      <Line label={`÷ ${daysText(budget.daysToCover)}`} value={t('hasta {date}', { date: formatDate(budget.windowEnd) })} />
      <Line label={t('= Por día')} value={formatMoney(budget.budgetCents)} strong />
      <AppText variant="caption" muted>
        {t('{days} {until}, contando hoy. No cambia hasta mañana; lo que no gastes pasa a los días siguientes.', {
          days: daysText(budget.daysToCover),
          until: t(REASON[budget.windowReason]),
        })}
        {budget.shortfallCents > 0 && ` ${t('Te faltan {amount}, así que hoy es S/ 0.00.', { amount: formatMoney(budget.shortfallCents) })}`}
      </AppText>
    </View>
  );
};
