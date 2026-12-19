import { addMonths, type MonthKey } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { monthLabel } from '@/app/shared/presentation/format/format';
import { AppText, IconButton, Row } from './primitives';

/** Selector de mes para el historial: ‹ diciembre 2026 ›. No permite meses futuros. */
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
      <IconButton icon="chevron-left" filled label={t('Mes anterior')} onPress={() => onChange(addMonths(month, -1))} />
      <AppText variant="heading">
        {monthLabel(month)}
      </AppText>
      <IconButton
        icon="chevron-right"
        filled label={t('Mes siguiente')}
        onPress={() => onChange(addMonths(month, 1))}
        disabled={atCurrent}
      />
    </Row>
  );
};
