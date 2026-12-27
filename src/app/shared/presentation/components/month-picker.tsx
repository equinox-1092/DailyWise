import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { addMonths, type MonthKey } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { monthLabel, monthNames, monthTitle } from '@/app/shared/presentation/format/format';
import { space } from '@/app/shared/presentation/theme/tokens';
import { Sheet } from './feedback';
import { AppText, Chip, IconButton, Row } from './primitives';

/** Selector de mes para el historial: ‹ Diciembre ›, con el año solo si no es este. No permite meses futuros. */
export const MonthPicker = ({
  month,
  current,
  onChange,
}: {
  month: MonthKey;
  current: MonthKey;
  onChange: (m: MonthKey) => void;
}) => {
  const atCurrent = month >= current;
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <IconButton icon="chevron-left" label={t('Mes anterior')} onPress={() => onChange(addMonths(month, -1))} />
      <AppText variant="heading">
        {monthTitle(month, current)}
      </AppText>
      <IconButton
        icon="chevron-right"
        label={t('Mes siguiente')}
        onPress={() => onChange(addMonths(month, 1))}
        disabled={atCurrent}
      />
    </Row>
  );
};

/** Los doce meses de un año, para saltar a cualquiera de una vez. */
export const MonthSheet = ({ visible, month, current, onPick, onClose }: { visible: boolean; month: MonthKey; current: MonthKey; onPick: (m: MonthKey) => void; onClose: () => void }) => (
  <Sheet visible={visible} onClose={onClose} title={t('Elige un mes')}>
    {visible && <Months month={month} current={current} onPick={onPick} />}
  </Sheet>
);

const Months = ({ month, current, onPick }: { month: MonthKey; current: MonthKey; onPick: (m: MonthKey) => void }) => {
  const [year, setYear] = useState(Number(month.slice(0, 4)));
  return (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        <IconButton icon="chevron-left" label={t('Año anterior')} onPress={() => setYear(year - 1)} />
        <AppText variant="heading">{year}</AppText>
        <IconButton icon="chevron-right" label={t('Año siguiente')} disabled={year >= Number(current.slice(0, 4))} onPress={() => setYear(year + 1)} />
      </Row>
      <View style={s.grid}>
        {monthNames().map((name, i) => {
          const key = `${year}-${String(i + 1).padStart(2, '0')}`;
          return (
            <View key={key} style={[s.cell, key > current && { opacity: 0.4 }]}>
              <Chip label={name.slice(0, 1).toUpperCase() + name.slice(1, 3)} accessibilityLabel={monthLabel(key)} selected={key === month} disabled={key > current} onPress={() => onPick(key)} />
            </View>
          );
        })}
      </View>
    </>
  );
};

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: { flexBasis: '30%', flexGrow: 1 },
});
