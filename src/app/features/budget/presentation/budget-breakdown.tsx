import { View } from 'react-native';
import type { DailyBudget } from '@/app/features/budget/domain/daily-budget';
import { formatDate, formatMoney, plural } from '@/app/shared/presentation/format/format';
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
  PROXIMO_COBRO: 'hasta el día anterior a tu próximo cobro',
  COBRO_ESTIMADO: 'hasta el día anterior a tu cobro estimado',
  FIN_DE_MES: 'hasta fin de mes',
};

/** "¿Cómo se calculó?" con los números del usuario. */
export const BudgetBreakdown = ({ budget }: { budget: DailyBudget }) => {
  const c = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <Line label="Dinero disponible" value={formatMoney(budget.availableCents)} />
      <Line label="− Ahorro por apartar" value={formatMoney(budget.pendingSavingsCents)} />
      <Line label="− Pagos fijos pendientes" value={formatMoney(budget.pendingFixedCents)} />
      <Line label="− Colchón" value={formatMoney(budget.cushionCents)} />
      <View style={{ height: 1, backgroundColor: c.border }} />
      <Line label="= Libre para gastar" value={formatMoney(budget.freeCents)} strong />
      <Line label={`÷ ${plural(budget.daysToCover, 'día', 'días')}`} value={`hasta ${formatDate(budget.windowEnd)}`} />
      <Line label="= Por día" value={formatMoney(budget.budgetCents)} strong />
      <AppText variant="caption" muted>
        Cubrimos {plural(budget.daysToCover, 'día', 'días')} {REASON[budget.windowReason]}, contando hoy. Redondeamos hacia
        abajo al céntimo. Se calcula al empezar el día y no cambia hasta mañana; lo que no gastes se reparte en los días
        siguientes.
        {budget.shortfallCents > 0 && ` Como el resultado es negativo, hoy es S/ 0.00 y te faltan ${formatMoney(budget.shortfallCents)} en total.`}
      </AppText>
    </View>
  );
};
