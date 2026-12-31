import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { assignableMoney } from '@/app/features/budget/domain/assignable';
import { monthlyEquivalent } from '@/app/features/budget/domain/financial-profile';
import { syncSavings } from '@/app/features/budget/domain/savings';
import { fitLimits, limitRows, totalLeft } from '@/app/features/categories/domain/limits';
import { monthlyCents } from '@/app/features/fixed-payments/domain/fixed-payment';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { AmountSheet } from '@/app/shared/presentation/components/amount-sheet';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { Slider } from '@/app/shared/presentation/components/controls';
import { BigAmount, DayRing } from '@/app/shared/presentation/components/day-ring';
import { ErrorText, Notice } from '@/app/shared/presentation/components/feedback';
import { Checkbox } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, formatPercent } from '@/app/shared/presentation/format/format';
import { space } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';

/** El dominio admite hasta 90 %. */
const MAX_PERCENT = 90;

/** Meta de ahorro mensual en % o en S/. Con ingreso variable solo hay %: se aplica a cada ingreso. */
export const SavingsGoalScreen = () => {
  const goBack = useGoBack();
  const { width } = useWindowDimensions();
  const userId = useUserId();
  const profile = useProfile();
  const setProfile = useAppStore((s) => s.setProfile);
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const { budget, categoryCatalog, fixedPayments, movements, onboarding } = useContainer();
  const [fit, setFit] = useState(true);
  const [goal, setGoal] = useState(profile.savings);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: fixedTotal } = useAsync(
    async () => (await fixedPayments.listFixedPayments(userId)).filter((p) => p.active).reduce((sum, p) => sum + monthlyCents(p), 0),
    [userId],
  );

  /** Los límites de las categorías y el dinero del que salen, que baja si sube la meta. */
  const { data: now } = useAsync(async () => {
    const today = budget.today();
    const [inputs, categories, totals] = await Promise.all([
      budget.assignableInputs(userId, profile),
      categoryCatalog.listCategories(userId),
      movements.monthTotals(userId, monthOf(today)),
    ]);
    return { today, inputs, rows: limitRows(categories, totals.byCategory) };
  }, [userId, profile]);

  const fixed = profile.fixedIncome !== null;
  const income = profile.fixedIncome ? monthlyEquivalent(profile.fixedIncome) : (profile.variableIncome?.referenceMonthlyCents ?? null);
  const value = Math.max(0, goal.value);
  const synced = syncSavings(goal.mode === 'PORCENTAJE' ? { percent: value } : { amountCents: value }, income ?? 0);
  const left = (income ?? 0) - synced.amountCents;
  const changed = goal.mode !== profile.savings.mode || goal.value !== profile.savings.value;
  const tooMuch = goal.mode === 'MONTO' && income !== null && value > income;

  const maxCents = now ? assignableMoney({ ...profile, savings: { ...goal, value } }, now.today, now.inputs).maxCents : 0;
  const limitsLeft = totalLeft(now?.rows ?? []);
  const limitsOver = !tooMuch && now !== undefined && limitsLeft > maxCents;
  // Menos de S/ 1 no vale la pena repartirlo.
  const canFit = limitsOver && maxCents >= 100;

  const fitToGoal = async () => {
    if (!now || !canFit || !fit) return;
    const changes = fitLimits(now.rows, maxCents);
    const before = now.rows.filter((row) => changes.some((x) => x.id === row.id));
    await categoryCatalog.setLimits(userId, changes);
    invalidate();
    showToast({ message: t('Límites actualizados'), actionLabel: t('Deshacer'), onAction: () => categoryCatalog.setLimits(userId, before).then(invalidate) });
  };

  const save = async () => {
    setError(null);
    if (!changed) return fitToGoal(); // guardar recalcula el día: sin cambios no se toca
    const draft = profileToDraft(profile, budget.today());
    const next = await onboarding.changeProfile(
      userId,
      profile,
      fixed ? { ...draft, savings: goal } : { ...draft, variableIncome: { ...draft.variableIncome, savingsPercent: goal.value } },
    );
    setProfile(next);
    await fitToGoal();
  };

  const percent = formatPercent(synced.percent);
  const free = left - (fixedTotal ?? 0);
  return (
    <Screen
      header={<BackHeader title={t('Ahorro del mes')} />}
      edges={['top', 'bottom']}
      footer={
        <>
          {/* Junto al botón y no arriba: guardar también cambia los límites, y eso tiene que verse. */}
          {canFit ? (
            <Checkbox label={t('Bajar mis límites a {amount}', { amount: formatMoney(maxCents) })} checked={fit} onChange={setFit} />
          ) : (
            limitsOver && <Notice tone="warn" icon="alert-outline" text={t('Este mes, con esta meta no te queda dinero para los {limits} de tus límites', { limits: formatMoney(limitsLeft) })} />
          )}
          <ErrorText text={tooMuch ? t('Es más que tu ingreso') : error} />
          <SaveButton label={t('Guardar')} icon="check" disabled={tooMuch} save={save} onSaved={goBack} onError={(e) => setError(describeError(e))} />
          {fixed && <Button label={t('Escribir un monto en soles')} kind="ghost" onPress={() => setTyping(true)} />}
        </>
      }
    >
      <DayRing size={Math.min(284, width - 2 * space.page)} ratio={synced.percent / 10_000}>
        <AppText muted maxFontSizeMultiplier={1.3}>
          {t('Ahorrarás')}
        </AppText>
        {income === null ? (
          <AppText variant="display" money maxFontSizeMultiplier={1}>
            {percent}
          </AppText>
        ) : (
          <BigAmount text={formatMoney(synced.amountCents)} width={216} />
        )}
        <AppText variant="note" muted maxFontSizeMultiplier={1.3}>
          {income === null ? t('De cada ingreso') : t('{percent} de tu ingreso', { percent })}
        </AppText>
      </DayRing>
      <Slider
        label={t('Porcentaje de ahorro')}
        value={Math.min(MAX_PERCENT, synced.percent / 100)}
        max={MAX_PERCENT}
        step={1}
        valueText={income === null ? percent : t('{percent}, {amount}', { percent, amount: formatMoney(synced.amountCents) })}
        onChange={(v) => setGoal({ mode: 'PORCENTAJE', value: v * 100 })}
      />
      {income !== null && fixedTotal !== undefined && (
        <View style={{ gap: 2 }} accessibilityLiveRegion="polite">
          <AppText variant="title" money style={{ textAlign: 'center' }}>
            {free < 0 ? t('No cubre tus pagos fijos') : t('Te quedan {amount} para gastar', { amount: formatMoney(free) })}
          </AppText>
          <AppText muted money style={{ textAlign: 'center' }}>
            {free < 0 ? t('Faltan {amount}. Baja la meta', { amount: formatMoney(-free) }) : t('Unos {amount} al día', { amount: formatMoney(Math.floor(free / 3000) * 100) })}
          </AppText>
        </View>
      )}
      {canFit && (
        <Notice
          tone="warn"
          icon="alert-outline"
          text={t('Este mes, con esta meta puedes repartir {money} y en tus límites quedan {limits}', { money: formatMoney(maxCents), limits: formatMoney(limitsLeft) })}
        />
      )}
      <AmountSheet
        visible={typing}
        title={t('¿Cuánto quieres ahorrar al mes?')}
        value={synced.amountCents || null}
        onClose={() => setTyping(false)}
        onPick={(cents) => {
          setGoal({ mode: 'MONTO', value: cents });
          setTyping(false);
        }}
      />
    </Screen>
  );
};
