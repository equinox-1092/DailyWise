import { StyleSheet, View } from 'react-native';
import type { DayResult } from '@/app/features/streaks/domain/daily-streak';
import { daysInMonth, type LocalDate, type MonthKey, startOfMonth } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { AppText, Icon, type IconName, Row } from '@/app/shared/presentation/components/primitives';
import { fullDate, weekInitials } from '@/app/shared/presentation/format/format';
import { type Palette, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

type Look = { icon: IconName | null; bg: string; fg: string };

/** Los días buenos van en el color de la racha, sin icono; los demás llevan uno, para no depender del color. */
const looks = (c: Palette) =>
  ({
    bien: { icon: null, bg: c.accentSoft, fg: c.onAccentSoft },
    salvo: { icon: 'shield', bg: c.accentSoft, fg: c.onAccentSoft },
    paso: { icon: 'close', bg: c.badSoft, fg: c.onBadSoft },
    nada: { icon: 'minus', bg: c.surfaceAlt, fg: c.textMuted },
    hoy: { icon: null, bg: c.primary, fg: c.onPrimary },
  }) satisfies Record<string, Look>;

const LABEL = { bien: msg('Dentro del límite'), salvo: msg('Día salvado'), paso: msg('Te pasaste'), nada: msg('Sin registro'), hoy: msg('Hoy') };

export const kindOf = (d: DayResult): Exclude<keyof typeof LABEL, 'hoy'> => (d.protected ? 'salvo' : d.outcome === 'CUMPLIDO' ? 'bien' : d.outcome === 'EXCEDIDO' ? 'paso' : 'nada');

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
        const kind = date === today ? 'hoy' : result ? kindOf(result) : null;
        const look: Look | null = kind && looks(c)[kind];
        return (
          <View key={date} style={s.cell} accessible accessibilityLabel={kind ? `${fullDate(date)}: ${t(LABEL[kind])}` : fullDate(date)}>
            <View style={[s.day, look && { backgroundColor: look.bg }]}>
              <AppText variant={look ? 'label' : 'note'} color={look ? look.fg : c.textMuted} maxFontSizeMultiplier={1.2} style={s.number}>
                {i + 1}
              </AppText>
              {look?.icon && <Icon name={look.icon} size={14} color={look.fg} />}
            </View>
          </View>
        );
      })}
    </View>
  );
};

export const StreakLegend = () => {
  const c = useTheme();
  return (
    <View style={s.legend}>
      {(['bien', 'salvo', 'paso', 'nada'] as const).map((k) => {
        const look: Look = looks(c)[k];
        return (
          <Row key={k} style={s.legendItem}>
            <View style={[s.swatch, { backgroundColor: look.bg }]}>{look.icon && <Icon name={look.icon} size={14} color={look.fg} />}</View>
            <AppText variant="note" muted style={{ flex: 1 }}>
              {t(LABEL[k])}
            </AppText>
          </Row>
        );
      })}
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
    <RuleLine icon="wallet-outline" text={t('Un día sin registros no suma. ¿No gastaste? Toca "No gasté" ese día o el siguiente.')} />
    <RuleLine icon="calendar-clock-outline" text={t('Anota tus gastos ese día o el siguiente. Después ya no rescatan el día.')} />
    <RuleLine icon="shield-check-outline" text={t('Tienes 2 protectores al mes. Cada uno conserva tu racha un día, sin sumarlo.')} />
    <RuleLine icon="piggy-bank-outline" text={t('Suma un mes si tu ahorro crece lo que pusiste de meta. Tienes hasta el día 2 para completarlo.')} />
  </View>
);

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.xs },
  cell: { width: `${100 / 7}%`, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', minHeight: 28 },
  day: { alignSelf: 'stretch', height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  number: { lineHeight: 18 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.sm, paddingTop: space.md, paddingHorizontal: space.xs, paddingBottom: space.xs },
  legendItem: { width: '50%' },
  swatch: { width: 24, height: 24, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
});
