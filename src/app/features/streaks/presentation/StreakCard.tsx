import { StyleSheet, View } from 'react-native';
import type { StreakSummary } from '@/app/features/streaks/application/streaks';
import type { DayResult } from '@/app/features/streaks/domain/daily-streak';
import type { MonthOutcome } from '@/app/features/streaks/domain/monthly-streak';
import { AppText, Button, Card, Icon, IconButton, type IconName, Row } from '@/app/shared/presentation/components/primitives';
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
  CUMPLIDO: 'meta cumplida',
  NO_CUMPLIDO: 'meta no cumplida',
  SIN_INGRESOS: 'sin ingresos',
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
        <IconButton icon="help-circle-outline" label="Cómo funcionan las rachas" color={c.primary} onPress={onExplain} />
      </Row>
      <AppText variant="title" accessibilityLabel={`Racha diaria: ${plural(summary.current, 'día', 'días')}`}>
        {plural(summary.current, 'día', 'días')}
      </AppText>
      <AppText variant="caption" muted>
        Mejor: {plural(summary.best, 'día', 'días')} · Protectores: {summary.protectorsLeft} de 2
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
          <AppText style={{ flex: 1 }}>Hoy sin gastos</AppText>
        </Row>
      ) : summary.canConfirmToday ? (
        <Button label="Hoy no gasté" kind="secondary" icon="wallet-outline" onPress={onConfirmNoSpend} />
      ) : null}

      <View style={[s.divider, { backgroundColor: c.border }]} />
      <AppText>
        Ahorro: {plural(monthly.current, 'mes seguido', 'meses seguidos')}
      </AppText>
      {monthly.lastMonth && monthly.lastOutcome && (
        <AppText variant="caption" muted>
          {monthLabel(monthly.lastMonth)}: {MONTH_TEXT[monthly.lastOutcome]}
        </AppText>
      )}
    </Card>
  );
};

const RuleLine = ({ icon, text }: { icon: IconName; text: string }) => {
  const c = useTheme();
  return (
    <Row style={{ alignItems: 'flex-start' }}>
      <Icon name={icon} size={20} color={c.primary} />
      <AppText style={{ flex: 1 }}>{text}</AppText>
    </Row>
  );
};

/** Reglas de las rachas, para la hoja "?". */
export const StreakRules = () => (
  <View style={{ gap: space.sm }}>
    <RuleLine icon="check" text="Suma un día si no pasas tu presupuesto." />
    <RuleLine icon="wallet-outline" text='Un día sin registros no suma. ¿No gastaste? Toca "Hoy no gasté".' />
    <RuleLine icon="shield-check-outline" text="Tienes 2 protectores al mes; cada uno salva un día." />
    <RuleLine icon="piggy-bank-outline" text="Suma un mes si apartas tu meta. Un mes sin ingresos no cuenta." />
  </View>
);

const s = StyleSheet.create({
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  day: { width: 28, height: 28, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth },
});
