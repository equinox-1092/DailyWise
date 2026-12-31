import { View } from 'react-native';
import { type DailyBudget, surplusCents } from '@/app/features/budget/domain/daily-budget';
import { msg, t } from '@/app/shared/i18n';
import { AmountLine } from '@/app/shared/presentation/components/amount-line';
import { Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button } from '@/app/shared/presentation/components/primitives';
import { formatMoney, together } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

const UNTIL = {
  PROXIMO_COBRO: { one: msg('Para 1 día, hasta cobrar'), many: msg('Entre {n} días, hasta cobrar') },
  COBRO_ESTIMADO: { one: msg('Para 1 día, hasta tu cobro estimado'), many: msg('Entre {n} días, hasta tu cobro estimado') },
  TREINTA_DIAS: { one: msg('Entre {n} días, sin fecha de cobro'), many: msg('Entre {n} días, sin fecha de cobro') },
  FIN_DE_MES: { one: msg('Para 1 día, hasta fin de mes'), many: msg('Entre {n} días, hasta fin de mes') },
};

/** Las cuentas de la cifra del día, con los números de cada persona. */
const Breakdown = ({ budget, savedCents }: { budget: DailyBudget; savedCents: number }) => {
  const c = useTheme();
  const n = budget.daysToCover;
  const until = UNTIL[budget.windowReason];
  return (
    <View>
      <AmountLine label={t('Tienes')} value={formatMoney(budget.availableCents + savedCents)} />
      {savedCents > 0 && <AmountLine label={t('Ya ahorrado')} value={formatMoney(-savedCents)} />}
      <AmountLine label={t('Ahorro por apartar')} value={formatMoney(-budget.pendingSavingsCents)} />
      <AmountLine label={t('Pagos pendientes y por venir')} value={formatMoney(-budget.pendingFixedCents)} />
      <AmountLine label={t('Para imprevistos')} value={formatMoney(-budget.cushionCents)} />
      <View style={{ height: 1, backgroundColor: c.border, marginVertical: space.xs }} />
      <AmountLine label={t('Libre para gastar')} value={formatMoney(budget.freeCents)} strong />
      <AmountLine label={n === 1 ? t(until.one) : t(until.many, { n })} value={formatMoney(budget.budgetCents)} strong />
    </View>
  );
};

/** "Cómo se calcula": se abre al tocar la cifra del día. */
export const BreakdownSheet = ({ budget, savedCents, visible, onClose }: { budget: DailyBudget; /** Lo apartado antes de este día. */ savedCents: number; visible: boolean; onClose: () => void }) => (
  <Sheet visible={visible} onClose={onClose} title={together(t('De dónde salen tus {amount}', { amount: formatMoney(budget.budgetCents) }))}>
    <Breakdown budget={budget} savedCents={savedCents} />
    <AppText variant="note" muted>
      {budget.shortfallCents > 0
        ? t('Te faltan {amount}, por eso hoy es S/ 0.00', { amount: formatMoney(budget.shortfallCents) })
        : budget.salaryCents > 0
          ? t('Ya cuenta lo que cobraste ese día. Lo que no gastes pasa a los días siguientes')
          : t('No cambia hasta mañana. Lo que no gastes pasa a los días siguientes')}
    </AppText>
    {surplusCents(budget) > 0 && (
      <AppText variant="note" muted>
        {t('Como mucho te ofrecemos 1.5 veces tu día normal. Los {amount} que sobran los puedes ahorrar', { amount: formatMoney(surplusCents(budget)) })}
      </AppText>
    )}
    <Button label={t('Entendido')} onPress={onClose} />
  </Sheet>
);
