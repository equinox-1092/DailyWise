import { StyleSheet, View } from 'react-native';
import type { DayResult } from '@/app/features/streaks/domain/daily-streak';
import { daysInMonth, type LocalDate, type MonthKey, startOfMonth } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { AppText, Icon, type IconName, Row } from '@/app/shared/presentation/components/primitives';
import { fullDate, weekInitials } from '@/app/shared/presentation/format/format';
import { type Palette, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Cada día se distingue por color, icono y texto (lector de pantalla y leyenda), nunca solo por color. */
const dayLook = (d: DayResult, c: Palette): { icon: IconName; bg: string; fg: string; text: string } => {
  if (d.protected) return { icon: 'shield', bg: c.primarySoft, fg: c.onPrimarySoft, text: t('salvado por un protector') };
  if (d.outcome === 'CUMPLIDO') return { icon: 'check', bg: c.goodSoft, fg: c.onGoodSoft, text: t('cumplido') };
  if (d.outcome === 'EXCEDIDO') return { icon: 'close', bg: c.badSoft, fg: c.onBadSoft, text: t('te pasaste del límite') };
  return { icon: 'minus', bg: c.surfaceAlt, fg: c.textMuted, text: t('sin registro') };
};

/** Casillas vacías antes del día 1 (la semana empieza el lunes). */
const leadingBlanks = (month: MonthKey) => {
  const [y, m] = month.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
};

export const StreakCalendar = ({ month, days, today }: { month: MonthKey; days: DayResult[]; today: LocalDate }) => {
  const c = useTheme();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const prefix = startOfMonth(month).slice(0, 8);
  return (
    <View style={s.grid}>
      {weekInitials().map((w, i) => (
        <View key={`w${i}`} style={s.cell} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <AppText variant="caption" muted>
            {w}
          </AppText>
        </View>
      ))}
      {Array.from({ length: leadingBlanks(month) }, (_, i) => (
        <View key={`b${i}`} style={s.cell} />
      ))}
      {Array.from({ length: daysInMonth(month) }, (_, i) => {
        const date = `${prefix}${String(i + 1).padStart(2, '0')}`;
        const result = byDate.get(date);
        const look = date === today ? { icon: null, bg: c.primary, fg: c.onPrimary, text: t('Hoy') } : result ? dayLook(result, c) : null;
        return (
          <View key={date} style={s.cell} accessible accessibilityLabel={look ? `${fullDate(date)}: ${look.text}` : fullDate(date)}>
            <View style={[s.day, look && { backgroundColor: look.bg }]}>
              <AppText variant="caption" color={look ? look.fg : c.textMuted} maxFontSizeMultiplier={1.2} style={s.number}>
                {i + 1}
              </AppText>
              {look?.icon && <Icon name={look.icon} size={11} color={look.fg} />}
            </View>
          </View>
        );
      })}
    </View>
  );
};

const LEGEND: { icon: IconName; label: string; color: (c: Palette) => string }[] = [
  { icon: 'check', label: msg('Cumplido'), color: (c) => c.good },
  { icon: 'close', label: msg('Fallido'), color: (c) => c.bad },
  { icon: 'shield', label: msg('Protegido'), color: (c) => c.primary },
  { icon: 'minus', label: msg('Sin registro'), color: (c) => c.textMuted },
];

export const StreakLegend = () => {
  const c = useTheme();
  return (
    <View style={s.legend}>
      {LEGEND.map((l) => (
        <Row key={l.label} gap={space.xs}>
          <Icon name={l.icon} size={14} color={l.color(c)} />
          <AppText variant="caption" muted>
            {t(l.label)}
          </AppText>
        </Row>
      ))}
    </View>
  );
};

const RuleLine = ({ icon, text }: { icon: IconName; text: string }) => {
  const c = useTheme();
  return (
    <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
      <Icon name={icon} size={20} color={c.primary} />
      <AppText style={{ flex: 1 }}>{text}</AppText>
    </Row>
  );
};

/** Reglas de las rachas, para la hoja de ayuda y las preguntas frecuentes. */
export const StreakRules = () => (
  <View style={{ gap: space.md }}>
    <RuleLine icon="check" text={t('Suma un día si no pasas tu presupuesto.')} />
    <RuleLine icon="wallet-outline" text={t('Un día sin registros no suma. ¿No gastaste? Toca "Hoy no gasté".')} />
    <RuleLine icon="shield-check-outline" text={t('Tienes 2 protectores al mes; cada uno salva un día.')} />
    <RuleLine icon="piggy-bank-outline" text={t('Suma un mes si apartas tu meta. Un mes sin ingresos no cuenta.')} />
  </View>
);

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.xs },
  cell: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center', minHeight: 28 },
  day: { width: 38, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  number: { lineHeight: 15 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.xs },
});
