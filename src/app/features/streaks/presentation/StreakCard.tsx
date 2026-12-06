import { StyleSheet, View } from 'react-native';
import type { StreakSummary } from '@/app/features/streaks/application/streaks';
import type { DayResult } from '@/app/features/streaks/domain/daily-streak';
import type { MonthOutcome } from '@/app/features/streaks/domain/monthly-streak';
import { AppText, Button, Card, Icon, type IconName, Row } from '@/app/shared/presentation/components/primitives';
import { formatDate, monthLabel, plural } from '@/app/shared/presentation/format/format';
import { type Palette, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Cada día se distingue por color, ícono y texto (lector de pantalla y leyenda), nunca solo por color. */
const dayLook = (d: DayResult, c: Palette): { icon: IconName; bg: string; fg: string; text: string } => {
  if (d.protected) return { icon: 'shield-check-outline', bg: c.warnSoft, fg: c.warn, text: 'cuenta gracias a un protector' };
  if (d.outcome === 'CUMPLIDO') return { icon: 'check', bg: c.goodSoft, fg: c.good, text: 'cumplido' };
  if (d.outcome === 'EXCEDIDO') return { icon: 'close', bg: c.badSoft, fg: c.bad, text: 'te pasaste del límite' };
  return { icon: 'minus', bg: c.surfaceAlt, fg: c.textMuted, text: 'sin registro' };
};

const MONTH_TEXT: Record<MonthOutcome, string> = {
  CUMPLIDO: 'cumpliste tu meta de ahorro',
  NO_CUMPLIDO: 'no llegaste a tu meta de ahorro',
  SIN_INGRESOS: 'no hubo ingresos',
};

export const StreakCard = ({
  summary,
  onConfirmNoSpend,
  onExplain,
}: {
  summary: StreakSummary;
  onConfirmNoSpend: () => void;
  onExplain: () => void;
}) => {
  const c = useTheme();
  const { monthly } = summary;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <AppText variant="label" muted>
          Racha diaria
        </AppText>
        <Button label="?" kind="ghost" onPress={onExplain} style={{ minHeight: 48, minWidth: 48 }} />
      </Row>
      <AppText variant="title" accessibilityLabel={`Racha diaria: ${plural(summary.current, 'día', 'días')}`}>
        {plural(summary.current, 'día', 'días')}
      </AppText>
      <AppText variant="caption" muted>
        Mejor racha: {plural(summary.best, 'día', 'días')} · Protectores este mes: {summary.protectorsLeft} de 2
      </AppText>

      {summary.thisMonth.length > 0 && (
        <View style={s.days} accessibilityLabel="Días de este mes">
          {summary.thisMonth.map((d) => {
            const look = dayLook(d, c);
            return (
              <View key={d.date} accessible accessibilityLabel={`${formatDate(d.date)}: ${look.text}`} style={[s.day, { backgroundColor: look.bg }]}>
                <Icon name={look.icon} size={16} color={look.fg} />
              </View>
            );
          })}
        </View>
      )}

      {summary.todayConfirmed ? (
        <Row>
          <Icon name="check-circle-outline" size={20} color={c.good} />
          <AppText style={{ flex: 1 }}>Hoy: marcaste que no gastaste. Cuenta al terminar el día.</AppText>
        </Row>
      ) : summary.canConfirmToday ? (
        <Button label="Hoy no gasté" kind="secondary" icon="wallet-outline" onPress={onConfirmNoSpend} />
      ) : (
        <AppText variant="caption" muted>
          Hoy cuenta al terminar el día si no pasas tu límite.
        </AppText>
      )}

      <View style={[s.divider, { backgroundColor: c.border }]} />
      <AppText>
        Racha mensual de ahorro: {plural(monthly.current, 'mes', 'meses')}
        {monthly.best > monthly.current ? ` (mejor: ${monthly.best})` : ''}
      </AppText>
      {monthly.lastMonth && monthly.lastOutcome && (
        <AppText variant="caption" muted>
          En {monthLabel(monthly.lastMonth).toLowerCase()} {MONTH_TEXT[monthly.lastOutcome]}.
        </AppText>
      )}
    </Card>
  );
};

/** Reglas de las rachas, para la hoja "?". */
export const StreakRules = () => (
  <View style={{ gap: space.sm }}>
    <AppText>Un día suma a tu racha si gastas igual o menos que tu presupuesto de ese día.</AppText>
    <AppText>Si un día no gastas nada, toca &quot;Hoy no gasté&quot; ese mismo día. Un día sin registros no suma.</AppText>
    <AppText>Tienes 2 protectores cada mes. Si un día no cumples, se usa un protector y ese día cuenta igual.</AppText>
    <AppText>Puedes corregir los días de este mes y la racha se recalcula. Los meses ya cerrados no cambian.</AppText>
    <AppText>La racha mensual suma un mes si al cerrarlo apartaste tu meta de ahorro. Un mes sin ingresos no cuenta.</AppText>
  </View>
);

const s = StyleSheet.create({
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  day: { width: 28, height: 28, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth },
});
