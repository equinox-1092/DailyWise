import { useState } from 'react';
import { type FinancialProfile, type PayFrequency, type SavingsPlan } from '@/app/features/budget/domain/financial-profile';
import { addDays, type LocalDate, weekday } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { DayField } from '@/app/shared/presentation/components/date-wheel';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { Choice } from '@/app/shared/presentation/components/inputs';
import { AppText, ListGroup, ListRow } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { weekdayName } from '@/app/shared/presentation/format/format';

type Kind = SavingsPlan['kind'];
const KINDS: readonly { value: Kind; title: string; detail: string }[] = [
  { value: 'INGRESO', title: msg('Con cada ingreso'), detail: msg('Se aparta solo al registrarlo') },
  { value: 'FECHA', title: msg('En días fijos'), detail: msg('Se aparta solo ese día, de lo que ya cobraste') },
  { value: 'MANUAL', title: msg('Yo lo aparto'), detail: msg('Lo reservamos y tú tocas Apartar') },
];
const OFTEN: readonly { value: PayFrequency; label: string }[] = [
  { value: 'MENSUAL', label: msg('Cada mes') },
  { value: 'QUINCENAL', label: msg('Quincena') },
  { value: 'SEMANAL', label: msg('Semana') },
];

const dayText = (d: number) => (d === 31 ? t('fin de mes') : String(d));

/** El plan en pocas palabras. */
export const planText = ({ savingsPlan: plan = { kind: 'INGRESO' } }: FinancialProfile): string => {
  if (plan.kind !== 'FECHA') return plan.kind === 'INGRESO' ? t('Con cada ingreso') : t('Yo lo aparto');
  const { frequency, payDays, anchorDate } = plan.schedule;
  if (frequency === 'SEMANAL') return t('Cada {day}', { day: weekdayName(anchorDate) });
  const [first, second] = [...payDays].sort((a, b) => a - b);
  if (frequency === 'MENSUAL') return first === 31 ? t('El último día de cada mes') : t('El {n} de cada mes', { n: first });
  return t('{first} y {second} del mes', { first: dayText(first), second: dayText(second) });
};

/** Cuándo se aparta el ahorro: con cada ingreso, en los días que elija, o a mano. */
export const PlanForm = ({ value = { kind: 'INGRESO' }, today, onSave, onDone }: { value?: SavingsPlan; today: LocalDate; onSave: (plan: SavingsPlan) => Promise<unknown>; onDone: () => void }) => {
  const saved = value.kind === 'FECHA' ? value.schedule : null;
  const [kind, setKind] = useState<Kind>(value.kind);
  const [often, setOften] = useState<PayFrequency>(saved?.frequency ?? 'MENSUAL');
  const [days, setDays] = useState<number[]>(saved?.payDays.length ? saved.payDays : [1, 15]);
  const [anchor, setAnchor] = useState(saved?.frequency === 'SEMANAL' ? saved.anchorDate : today);
  const [error, setError] = useState<string | null>(null);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i)).sort((a, b) => ((weekday(a) + 6) % 7) - ((weekday(b) + 6) % 7));
  return (
    <>
      <ListGroup>
        {KINDS.map((k) => (
          <ListRow key={k.value} title={t(k.title)} detail={t(k.detail)} checked={kind === k.value} arrow={false} onPress={() => setKind(k.value)} />
        ))}
      </ListGroup>
      {kind === 'FECHA' && (
        <>
          <SegmentedControl options={OFTEN.map((o) => ({ value: o.value, label: t(o.label) }))} value={often} onChange={setOften} />
          {often === 'SEMANAL' ? (
            <>
              <AppText variant="label">{t('¿Qué día de la semana?')}</AppText>
              <Choice options={week.map((d) => ({ value: d, label: weekdayName(d) }))} value={week.find((d) => weekday(d) === weekday(anchor))} onChange={setAnchor} />
            </>
          ) : (
            <>
              <DayField label={often === 'MENSUAL' ? t('Día') : t('Primer día')} title={t('¿Qué día apartas?')} value={days[0]} onDay={(d) => setDays([d, days[1] ?? 15])} />
              {often === 'QUINCENAL' && <DayField label={t('Segundo día')} title={t('¿Qué día apartas?')} value={days[1]} onDay={(d) => setDays([days[0], d])} />}
            </>
          )}
        </>
      )}
      <ErrorText text={error} />
      <SaveButton
        label={t('Guardar')}
        icon="check"
        save={() => {
          setError(null);
          return onSave(kind === 'FECHA' ? { kind, schedule: { frequency: often, payDays: often === 'SEMANAL' ? [] : days.slice(0, often === 'MENSUAL' ? 1 : 2), anchorDate: anchor } } : { kind });
        }}
        onSaved={onDone}
        onError={(e) => setError(describeError(e))}
      />
    </>
  );
};
