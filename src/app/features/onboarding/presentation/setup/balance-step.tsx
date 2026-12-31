import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { EARLY_PAY_DAYS } from '@/app/features/budget/domain/salary';
import { cashToday } from '@/app/features/onboarding/domain/setup-draft';
import { previewSetup, withSuggestions } from '@/app/features/onboarding/domain/setup-preview';
import { diffDays } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { AmountSheet } from '@/app/shared/presentation/components/amount-sheet';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { Chip, ListGroup, ListRow, Row } from '@/app/shared/presentation/components/primitives';
import { formatMoney, longDate, together } from '@/app/shared/presentation/format/format';
import { space } from '@/app/shared/presentation/theme/tokens';
import { errorFor, type StepProps } from './step-kit';

/** Qué parte de lo que tiene ya es ahorro y si ahí está su último sueldo. Las dos se pueden dejar sin responder. */
export const WhatIsInside = ({ draft, update, errors, today }: StepProps) => {
  const [asking, setAsking] = useState(false);
  const saved = draft.alreadySavedCents ?? 0;
  const next = draft.fixedIncome?.nextPayDate;
  const toSave = previewSetup(withSuggestions(draft, today), today).budget.pendingSavingsCents;
  return (
    <>
      <ListGroup>
        <ListRow icon="piggy-bank-outline" title={t('¿Cuánto de eso ya es ahorro?')} value={saved > 0 ? formatMoney(saved) : t('Nada')} onPress={() => setAsking(true)} />
        {draft.incomeType !== 'VARIABLE' && (
          <View>
            <ListRow
              icon="cash-check"
              title={t('¿Ahí está tu último sueldo?')}
              detail={
                draft.hasLastSalary === undefined
                  ? t('Para reservar tu ahorro desde hoy')
                  : draft.hasLastSalary
                    ? together(t('Reservamos {amount} para tu ahorro', { amount: formatMoney(toSave) }))
                    : t('Lo reservamos cuando cobres')
              }
            />
            <Row style={s.answers}>
              {([true, false] as const).map((yes) => (
                <View key={String(yes)} style={{ flex: 1 }}>
                  <Chip label={yes ? t('Sí') : t('No')} selected={draft.hasLastSalary === yes} onPress={() => update({ hasLastSalary: yes })} />
                </View>
              ))}
            </Row>
          </View>
        )}
        {draft.incomeType !== 'VARIABLE' && draft.hasLastSalary && next && diffDays(today, next) > 0 && diffDays(today, next) <= EARLY_PAY_DAYS && (
          <View>
            <ListRow icon="calendar-check-outline" title={t('¿Es el que te tocaba el {date}?', { date: longDate(next, today, 'short') })} detail={t('Si llegó antes, debe durarte hasta el cobro siguiente')} />
            <Row style={s.answers}>
              {([true, false] as const).map((yes) => (
                <View key={String(yes)} style={{ flex: 1 }}>
                  <Chip label={yes ? t('Sí') : t('No')} selected={draft.salaryIsNext === yes} onPress={() => update({ salaryIsNext: yes })} />
                </View>
              ))}
            </Row>
          </View>
        )}
      </ListGroup>
      <ErrorText text={errorFor(errors, 'ahorrado')} />
      <AmountSheet
        visible={asking}
        title={t('¿Cuánto ya es ahorro?')}
        value={saved || null}
        max={cashToday(draft)}
        onClose={() => setAsking(false)}
        onPick={(cents) => {
          update({ alreadySavedCents: cents || undefined });
          setAsking(false);
        }}
        onEmpty={() => {
          update({ alreadySavedCents: undefined });
          setAsking(false);
        }}
      />
    </>
  );
};

const s = StyleSheet.create({ answers: { paddingHorizontal: space.lg, paddingBottom: space.lg } });
