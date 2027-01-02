import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { assignableMoney, maxGoalCents } from '@/app/features/budget/domain/assignable';
import { budgetWindow } from '@/app/features/budget/domain/budget-window';
import { savingsBase, settleMonth, syncSavings } from '@/app/features/budget/domain/savings';
import { limitRows, totalLeft } from '@/app/features/categories/domain/limits';
import { monthlyCents } from '@/app/features/fixed-payments/domain/fixed-payment';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import { percentOf } from '@/app/shared/domain/money';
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
  /** null: como está guardado. */
  const [count, setCount] = useState<boolean | null>(null);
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
    const [inputs, { generalCents }, countable, categories, totals] = await Promise.all([
      budget.assignableInputs(userId, profile),
      budget.savingsStatus(userId, profile, today),
      budget.countable(userId, profile),
      categoryCatalog.listCategories(userId),
      movements.monthTotals(userId, monthOf(today)),
    ]);
    return { today, inputs, generalCents, countable, rows: limitRows(categories, totals.byCategory) };
  }, [userId, profile]);

  const fixed = profile.fixedIncome !== null;
  const income = profile.fixedIncome ? savingsBase(profile, now?.inputs.month.incomeCents ?? 0, monthOf(budget.today())) : (profile.variableIncome?.referenceMonthlyCents ?? null);
  const value = Math.max(0, goal.value);
  const synced = syncSavings(goal.mode === 'PORCENTAJE' ? { percent: value } : { amountCents: value }, income ?? 0);
  const left = (income ?? 0) - synced.amountCents;
  const goalChanged = goal.mode !== profile.savings.mode || goal.value !== profile.savings.value;
  const wasCounted = (now?.inputs.month.countedCents ?? 0) > 0;
  const counted = count ?? wasCounted;
  const changed = goalChanged || counted !== wasCounted;
  /** Lo que ya contaba o, si no, lo que se puede contar. */
  const older = wasCounted ? (now?.inputs.month.countedCents ?? 0) : (now?.countable ?? 0);
  const next = { ...profile, savings: { ...goal, value } };
  const month = now && { ...now.inputs.month, countedCents: counted ? older : 0 };
  const maxCents = now && month ? assignableMoney(next, now.today, { ...now.inputs, month }).maxCents : 0;
  /** Lo más que se puede ahorrar con lo que queda de este sueldo. Una meta que ya era mayor se puede dejar, no subir. */
  const limit = now && month ? maxGoalCents(next, now.today, { ...now.inputs, month }) : null;
  const saved = profile.fixedIncome ? syncSavings(profile.savings.mode === 'PORCENTAJE' ? { percent: profile.savings.value } : { amountCents: profile.savings.value }, income ?? 0).amountCents : 0;
  const cap = limit === null ? null : Math.max(limit, saved);
  const overLimit = limit !== null && synced.amountCents > limit;
  const tooMuch = (goal.mode === 'MONTO' && income !== null && value > income) || (cap !== null && synced.amountCents > cap);
  const settled = now && month && settleMonth(next, monthOf(now.today), month);
  /** Ya apartó la meta entera y además tiene lo de antes: contarlo no libera nada, hay que retirarlo. */
  const extra = settled && counted && settled.pendingCents === 0 ? Math.min(older, Math.max(0, now.generalCents - synced.amountCents)) : 0;
  const limitsLeft = totalLeft(now?.rows ?? []);
  const limitsOver = !tooMuch && now !== undefined && limitsLeft > maxCents;
  // Menos de S/ 1 no vale la pena repartirlo.
  const canFit = limitsOver && maxCents >= 100;

  const fitToGoal = async () => {
    if (!now || !canFit || !fit) return;
    const { undo } = await categoryCatalog.fitLimits(userId, now.rows, maxCents);
    invalidate();
    showToast({ message: t('Límites actualizados'), actionLabel: t('Deshacer'), onAction: () => undo().then(invalidate) });
  };

  const save = async () => {
    setError(null);
    if (!changed) return fitToGoal(); // guardar recalcula el día: sin cambios no se toca
    let current = profile;
    if (goalChanged) {
      const draft = profileToDraft(profile, budget.today());
      current = await onboarding.changeProfile(userId, profile, fixed ? { ...draft, savings: goal } : { ...draft, variableIncome: { ...draft.variableIncome, savingsPercent: goal.value } });
      setProfile(current);
    }
    if (counted !== wasCounted) {
      await budget.countSaved(userId, current, counted);
      invalidate();
    }
    await fitToGoal();
  };

  const percent = formatPercent(synced.percent);
  // Con el sueldo ya cobrado se dice lo que queda de verdad; antes, lo de un mes normal.
  const free = limit === null ? left - (fixedTotal ?? 0) : limit - synced.amountCents;
  const days = limit === null || !now ? 30 : budgetWindow(profile, now.today, { ...now.inputs.salary, dueOn: null }).days;
  const later = goalChanged && limit === null && settled ? settled.arrearsCents : 0;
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
          <ErrorText text={tooMuch ? (overLimit ? t('No te alcanza: ya gastaste parte de este sueldo') : t('Es más que tu ingreso')) : error} />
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
        onChange={(v) => setGoal(cap !== null && income !== null && percentOf(income, v * 100) > cap ? { mode: 'MONTO', value: cap } : { mode: 'PORCENTAJE', value: v * 100 })}
      />
      {income !== null && fixedTotal !== undefined && (
        <View style={{ gap: 2 }} accessibilityLiveRegion="polite">
          <AppText variant="title" money style={{ textAlign: 'center' }}>
            {free < 0 ? (limit === null ? t('No cubre tus pagos fijos') : t('No te alcanza para esta meta')) : t('Te quedan {amount} para gastar', { amount: formatMoney(free) })}
          </AppText>
          <AppText muted money style={{ textAlign: 'center' }}>
            {free < 0 ? t('Faltan {amount}. Baja la meta', { amount: formatMoney(-free) }) : t('Unos {amount} al día', { amount: formatMoney(Math.floor(free / days / 100) * 100) })}
          </AppText>
          {limit !== null && synced.amountCents >= limit && (
            <AppText variant="note" muted money style={{ textAlign: 'center' }}>
              {t('Con lo que te queda de este sueldo puedes ahorrar hasta {amount}', { amount: formatMoney(limit) })}
            </AppText>
          )}
          {later > 0 && (
            <AppText variant="note" muted money style={{ textAlign: 'center' }}>
              {t('La nueva meta vale desde tu próximo sueldo. Del actual te falta apartar {amount}', { amount: formatMoney(later) })}
            </AppText>
          )}
        </View>
      )}
      {older > 0 && (
        <View style={{ gap: space.xs }}>
          <Checkbox label={t('Contar los {amount} que ya tenía ahorrados', { amount: formatMoney(older) })} checked={counted} onChange={setCount} />
          <AppText variant="note" muted money accessibilityLiveRegion="polite">
            {!counted
              ? t('Ahora la meta es ahorro nuevo: se suma a lo que ya tenías')
              : extra > 0
                ? t('Ya apartaste de más: retira {amount} en Inicio para poder usarlo', { amount: formatMoney(extra) })
                : settled && settled.pendingCents > 0
                  ? t('Solo este mes. Te falta apartar {amount}', { amount: formatMoney(settled.pendingCents) })
                  : t('Solo este mes. Por ahora no te falta apartar nada')}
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
        max={cap ?? income ?? undefined}
        onClose={() => setTyping(false)}
        onPick={(cents) => {
          setGoal({ mode: 'MONTO', value: cents });
          setTyping(false);
        }}
      />
    </Screen>
  );
};
