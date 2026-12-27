import * as Haptics from 'expo-haptics';
import { memo, type ReactNode, useEffect, useRef, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { isValidLocalDate, type LocalDate } from '@/app/shared/domain/calendar';
import { clampDate, type DateLimits, type DatePart, turnWheel, wheelColumns } from '@/app/shared/domain/date-wheel';
import { t } from '@/app/shared/i18n';
import { formatDate, longDate, monthNames, parseDateInput } from '@/app/shared/presentation/format/format';
import { font, layout, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { ErrorText, Sheet } from './feedback';
import { TextField } from './inputs';
import { AppText, Button, Icon, type IconName, Press, Row } from './primitives';

const ROW = 48;
const AROUND = 2; // filas que se ven encima y debajo de la elegida

const WheelRow = memo(({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) => {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} style={s.row}>
      <AppText variant="body" color={selected ? c.onPrimarySoft : c.textMuted} maxFontSizeMultiplier={1.2} numberOfLines={1} style={selected && { fontFamily: font.semibold }}>
        {label}
      </AppText>
    </Pressable>
  );
});
WheelRow.displayName = 'WheelRow';

/**
 * Una columna: se arrastra con la física del sistema y se detiene en una fila, o se toca la fila.
 * Con lector de pantalla sube y baja de uno en uno.
 */
const WheelColumn = ({ name, items, labelOf, value, flex = 1, onChange }: { name: string; items: readonly number[]; labelOf: (n: number) => string; value: number; flex?: number; onChange: (n: number) => void }) => {
  const c = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  const index = Math.max(0, items.indexOf(value));
  /** Fila que está pasando por el centro. */
  const live = useRef(index);
  const go = (i: number, animated: boolean) => scroll.current?.scrollTo({ y: i * ROW, animated });
  useEffect(() => {
    if (index === live.current) return;
    // La movió otra columna: se acomoda sin girar.
    live.current = index;
    go(index, false);
  }, [index]);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.min(items.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ROW)));
    if (i === live.current) return;
    live.current = i;
    void Haptics.selectionAsync().catch(() => undefined);
    onChange(items[i]);
  };
  const step = (by: number) => {
    const next = items[index + by];
    if (next !== undefined) onChange(next);
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={name}
      accessibilityValue={{ text: labelOf(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={{ flex, height: ROW * (AROUND * 2 + 1) }}
    >
      <View pointerEvents="none" style={[s.band, { backgroundColor: c.primarySoft }]} />
      <ScrollView
        ref={scroll}
        contentOffset={{ x: 0, y: index * ROW }}
        onLayout={() => go(live.current, false)}
        onScroll={onScroll}
        scrollEventThrottle={16}
        snapToInterval={ROW}
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        contentContainerStyle={{ paddingVertical: ROW * AROUND }}
      >
        {items.map((n, i) => (
          <WheelRow key={n} label={labelOf(n)} selected={n === value} onPress={() => go(i, true)} />
        ))}
      </ScrollView>
    </View>
  );
};

/** Día, mes y año. Cada columna solo ofrece fechas dentro de los límites. */
const DateWheel = ({ value, limits, onChange }: { value: LocalDate; limits: DateLimits; onChange: (d: LocalDate) => void }) => {
  const columns = wheelColumns(value, limits);
  const months = monthNames();
  const at = { year: Number(value.slice(0, 4)), month: Number(value.slice(5, 7)), day: Number(value.slice(8, 10)) };
  const column = (part: DatePart, name: string, flex: number, labelOf: (n: number) => string = String) => (
    <WheelColumn name={name} items={columns[part]} labelOf={labelOf} value={at[part]} flex={flex} onChange={(n) => onChange(turnWheel(value, part, n, limits))} />
  );
  return (
    <Row gap={space.sm}>
      {column('day', t('Día'), 1)}
      {column('month', t('Mes'), 2, (n) => months[n - 1])}
      {column('year', t('Año'), 1.2)}
    </Row>
  );
};

/** Se ve como un campo, pero al tocarlo abre una hoja. */
export const PickerField = ({ label, text, placeholder, icon = 'calendar-blank-outline', error, hint, onPress }: { label: string; text?: string; placeholder: string; icon?: IconName; error?: string; hint?: string; onPress: () => void }) => {
  const c = useTheme();
  return (
    <View style={{ gap: space.xs + 2 }}>
      <AppText variant="label" color={error ? c.bad : c.text}>
        {label}
      </AppText>
      <Press
        accessibilityLabel={`${label}, ${text ?? placeholder}`}
        accessibilityHint={error ?? hint}
        onPress={onPress}
        style={[s.field, { backgroundColor: c.surface, borderColor: error ? c.bad : c.borderStrong }]}
      >
        <Icon name={icon} size={22} color={error ? c.bad : c.textMuted} />
        <AppText variant="row" color={text ? c.text : c.textMuted} style={{ flex: 1 }}>
          {text ?? placeholder}
        </AppText>
        <Icon name="chevron-down" size={22} color={c.textMuted} />
      </Press>
      {error ? (
        <ErrorText text={error} />
      ) : hint ? (
        <AppText variant="caption" muted>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
};

/** Lo elegido, en palabras, encima de la rueda. */
const Chosen = ({ text, note }: { text: string; note?: string }) => {
  const c = useTheme();
  return (
    <View accessibilityLiveRegion="polite">
      <AppText variant="heading" color={c.primary}>
        {text}
      </AppText>
      {note !== undefined && (
        <AppText variant="note" muted>
          {note}
        </AppText>
      )}
    </View>
  );
};

/** Hoja con la rueda de fechas. Quien prefiera el teclado puede escribirla. */
export const DateSheet = ({
  visible,
  title,
  today,
  value,
  min,
  max,
  shortcuts,
  noteFor,
  onPick,
  onClear,
  clearLabel = t('Sin fecha'),
  onClose,
}: DateLimits & {
  visible: boolean;
  title: string;
  today: LocalDate;
  value: LocalDate | null | undefined;
  shortcuts?: readonly { label: string; date: LocalDate }[];
  /** Consecuencia de esa fecha ("Son S/ 78 por semana"). */
  noteFor?: (d: LocalDate) => string | undefined;
  onPick: (d: LocalDate) => void;
  /** Si la fecha es opcional, cómo quitarla. */
  onClear?: () => void;
  clearLabel?: string;
  onClose: () => void;
}) => {
  const limits = { min, max };
  const start = clampDate(value && isValidLocalDate(value) ? value : today, limits);
  const [date, setDate] = useState(start);
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  // Cada vez que se abre, empieza en la fecha del campo.
  const [open, setOpen] = useState(visible);
  if (open !== visible) {
    setOpen(visible);
    if (visible) {
      setDate(start);
      setTyped(null);
      setError(undefined);
    }
  }
  const use = () => {
    if (typed === null) return onPick(date);
    const parsed = parseDateInput(typed);
    if (!parsed || !isValidLocalDate(parsed)) return setError(t('Escríbela así: 05/12/2026'));
    if (parsed < min) return setError(t('Desde el {date}', { date: formatDate(min) }));
    if (parsed > max) return setError(t('Hasta el {date}', { date: formatDate(max) }));
    onPick(parsed);
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={title} scroll={false}>
      {typed === null ? (
        <>
          <Chosen text={longDate(date, today)} note={noteFor?.(date)} />
          {shortcuts && (
            <Row gap={space.sm}>
              {shortcuts.map((x) => (
                <ShortcutButton key={x.label} label={x.label} onPress={() => setDate(clampDate(x.date, limits))} />
              ))}
            </Row>
          )}
          <DateWheel value={date} limits={limits} onChange={setDate} />
        </>
      ) : (
        <TextField
          label={t('Fecha')}
          value={typed}
          autoFocus
          placeholder={t('dd/mm/aaaa')}
          keyboardType="numbers-and-punctuation"
          error={error}
          onChangeText={(v) => {
            setTyped(v);
            setError(undefined);
          }}
        />
      )}
      <Button label={t('Usar esta fecha')} icon="check" onPress={use} />
      <Row gap={space.sm}>
        <Button
          label={typed === null ? t('Escribir la fecha') : t('Volver a la rueda')}
          kind="ghost"
          onPress={() => {
            setTyped(typed === null ? formatDate(date) : null);
            setError(undefined);
          }}
          style={{ flex: 1 }}
        />
        {onClear && <Button label={clearLabel} kind="ghost" onPress={onClear} style={{ flex: 1 }} />}
      </Row>
    </Sheet>
  );
};

const ShortcutButton = ({ label, onPress }: { label: string; onPress: () => void }): ReactNode => {
  const c = useTheme();
  return (
    <Press accessibilityLabel={label} onPress={onPress} style={[s.shortcut, { backgroundColor: c.surfaceAlt }]}>
      <AppText variant="label" style={{ textAlign: 'center' }}>
        {label}
      </AppText>
    </Press>
  );
};

/** Campo de fecha. Entrega null al quitarla (solo si es opcional). */
export const DateField = ({
  label,
  title,
  value,
  onDate,
  optional,
  error,
  hint,
  ...sheet
}: DateLimits & {
  label: string;
  title: string;
  today: LocalDate;
  value: LocalDate | null | undefined;
  onDate: (d: LocalDate | null) => void;
  optional?: boolean;
  clearLabel?: string;
  error?: string;
  hint?: string;
  shortcuts?: readonly { label: string; date: LocalDate }[];
  noteFor?: (d: LocalDate) => string | undefined;
}) => {
  const [open, setOpen] = useState(false);
  const pick = (d: LocalDate | null) => {
    setOpen(false);
    onDate(d);
  };
  return (
    <>
      <PickerField label={label} text={value ? longDate(value, sheet.today, 'field') : undefined} placeholder={t('Elegir fecha')} error={error} hint={hint} onPress={() => setOpen(true)} />
      <DateSheet {...sheet} visible={open} title={title} value={value} onPick={pick} onClear={optional ? () => pick(null) : undefined} onClose={() => setOpen(false)} />
    </>
  );
};

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
/** El dominio trata el 31 como fin de mes; 29 y 30 caen en el último día de los meses cortos. */
const LAST_DAY = 31;
export const monthDayText = (day: number): string => (day === LAST_DAY ? t('Fin de mes') : t('{n} de cada mes', { n: day }));

/** Un día que se repite cada mes. "Fin de mes" es una opción más de la rueda. */
export const DayField = ({ label, title, value, onDay, error, hint, noteFor }: { label: string; title: string; value: number | null | undefined; onDay: (d: number) => void; error?: string; hint?: string; noteFor?: (day: number) => string | undefined }) => {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(1);
  const start = value && DAYS.includes(value) ? value : null;
  return (
    <>
      <PickerField
        label={label}
        text={start === null ? undefined : monthDayText(start)}
        placeholder={t('Elegir día')}
        error={error}
        hint={hint}
        onPress={() => {
          setDay(start ?? 1);
          setOpen(true);
        }}
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title={title} scroll={false}>
        <Chosen text={day === LAST_DAY ? t('El último día de cada mes') : t('El {n} de cada mes', { n: day })} note={noteFor?.(day)} />
        <WheelColumn name={t('Día')} items={DAYS} labelOf={(n) => (n === LAST_DAY ? t('Fin de mes') : String(n))} value={day} onChange={setDay} flex={0} />
        <Button
          label={t('Usar este día')}
          icon="check"
          onPress={() => {
            setOpen(false);
            onDay(day);
          }}
        />
      </Sheet>
    </>
  );
};

const s = StyleSheet.create({
  row: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  band: { position: 'absolute', left: 0, right: 0, top: ROW * AROUND, height: ROW, borderRadius: radius.md },
  field: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: layout.field, borderWidth: 1, borderRadius: radius.control, paddingHorizontal: space.lg },
  shortcut: { flex: 1, minHeight: ROW, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs },
});
