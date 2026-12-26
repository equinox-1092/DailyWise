import { useState } from 'react';
import { View } from 'react-native';
import { monthlyEquivalent } from '@/app/features/budget/domain/financial-profile';
import { syncSavings } from '@/app/features/budget/domain/savings';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { Slider } from '@/app/shared/presentation/components/controls';
import { ErrorText, Notice } from '@/app/shared/presentation/components/feedback';
import { CentsInput } from '@/app/shared/presentation/components/inputs';
import { AppText, Card, IconTile, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';

/** El dominio admite hasta 90 %. */
const MAX_PERCENT = 90;

/** Meta de ahorro mensual en % o en S/. Con ingreso variable solo hay %: se aplica a cada ingreso. */
export const SavingsGoalScreen = () => {
  const goBack = useGoBack();
  const c = useTheme();
  const userId = useUserId();
  const profile = useProfile();
  const setProfile = useAppStore((s) => s.setProfile);
  const { budget, fixedPayments, onboarding } = useContainer();
  const [goal, setGoal] = useState(profile.savings);
  const [error, setError] = useState<string | null>(null);
  const { data: fixedTotal } = useAsync(
    async () => (await fixedPayments.listFixedPayments(userId)).filter((p) => p.active).reduce((sum, p) => sum + p.amountCents, 0),
    [userId],
  );

  const fixed = profile.fixedIncome !== null;
  const income = profile.fixedIncome ? monthlyEquivalent(profile.fixedIncome) : (profile.variableIncome?.referenceMonthlyCents ?? null);
  const value = Math.max(0, goal.value);
  const synced = syncSavings(goal.mode === 'PORCENTAJE' ? { percent: value } : { amountCents: value }, income ?? 0);
  const left = (income ?? 0) - synced.amountCents;
  const changed = goal.mode !== profile.savings.mode || goal.value !== profile.savings.value;
  const tooMuch = goal.mode === 'MONTO' && income !== null && value > income;

  const save = async () => {
    setError(null);
    if (!changed) return; // guardar recalcula el día: sin cambios no se toca
    const draft = profileToDraft(profile, budget.today());
    const next = await onboarding.changeProfile(
      userId,
      profile,
      fixed ? { ...draft, savings: goal } : { ...draft, variableIncome: { ...draft.variableIncome, savingsPercent: goal.value } },
    );
    setProfile(next);
  };

  return (
    <Screen
      header={<BackHeader title={t('Meta de ahorro')} />}
      edges={['top', 'bottom']}
      footer={
        <>
          <ErrorText text={error} />
          <SaveButton
            label={t('Guardar')}
            icon="check"
            save={save}
            onSaved={goBack}
            onError={(e) => setError(describeError(e))}
          />
        </>
      }
    >
      <Card style={{ gap: space.lg }}>
        {fixed && (
          <SegmentedControl
            options={[
              { value: 'PORCENTAJE', label: '%' },
              { value: 'MONTO', label: 'S/' },
            ]}
            value={goal.mode}
            onChange={(mode) => setGoal({ mode, value: mode === 'PORCENTAJE' ? synced.percent : synced.amountCents })}
          />
        )}
        {goal.mode === 'PORCENTAJE' ? (
          <>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <View>
                <AppText variant="caption" muted>
                  {t('Porcentaje')}
                </AppText>
                <AppText variant="headline" money color={c.primary}>
                  {formatPercent(synced.percent)}
                </AppText>
              </View>
              {income !== null && (
                <View style={{ alignItems: 'flex-end' }}>
                  <AppText variant="caption" muted>
                    {t('Monto')}
                  </AppText>
                  <AppText variant="headline" money>
                    {formatMoney(synced.amountCents)}
                  </AppText>
                </View>
              )}
            </Row>
            <Slider
              label={t('Porcentaje')}
              value={value / 100}
              max={MAX_PERCENT}
              step={1}
              valueText={formatPercent(value)}
              onChange={(v) => setGoal({ mode: 'PORCENTAJE', value: v * 100 })}
            />
          </>
        ) : (
          <CentsInput
            label={t('Monto al mes')}
            cents={goal.value}
            onCents={(cents) => setGoal({ mode: 'MONTO', value: cents ?? -1 })}
            error={tooMuch ? t('Es más que tu ingreso') : undefined}
            hint={t('{percent} de tu ingreso', { percent: formatPercent(synced.percent) })}
          />
        )}
      </Card>
      <Card tone="primary">
        <Row gap={space.md}>
          <IconTile icon="piggy-bank-outline" solid round />
          <AppText variant="heading" money color={c.onPrimarySoft} style={{ flex: 1 }}>
            {income === null
              ? t('Ahorrarás {percent} de cada ingreso', { percent: formatPercent(synced.percent) })
              : t('Ahorrarás {amount} al mes', { amount: formatMoney(synced.amountCents) })}
          </AppText>
        </Row>
        {income !== null && (
          <Row style={{ justifyContent: 'space-between' }}>
            <AppText color={c.onPrimarySoft} style={{ flex: 1 }}>
              {t('Te queda para gastar')}
            </AppText>
            <AppText variant="heading" money color={c.onPrimarySoft}>
              {formatMoney(left)}
            </AppText>
          </Row>
        )}
      </Card>
      {income !== null &&
        fixedTotal !== undefined &&
        fixedTotal > 0 &&
        (left < fixedTotal ? (
          <Notice tone="warn" icon="alert-outline" text={t('No cubre tus pagos fijos de {fixed}. Baja la meta.', { fixed: formatMoney(fixedTotal) })} />
        ) : (
          <Notice
            icon="information-outline"
            text={t('Tras tus pagos fijos de {fixed} te quedan {left}.', { fixed: formatMoney(fixedTotal), left: formatMoney(left - fixedTotal) })}
          />
        ))}
    </Screen>
  );
};
