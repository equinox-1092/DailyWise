import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { savingsText } from '@/app/features/budget/presentation/savings-text';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import { profileEditSteps, type SetupDraft, type StepErrors, validateStep } from '@/app/features/onboarding/domain/setup-draft';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer, useToday } from '@/app/main/session/container-context';
import { monthOf } from '@/app/shared/domain/calendar';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { BigAmount } from '@/app/shared/presentation/components/day-ring';
import { ErrorText, Sheet } from '@/app/shared/presentation/components/feedback';
import { CentsInput } from '@/app/shared/presentation/components/inputs';
import { AppText, ListGroup, ListRow, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney, plural } from '@/app/shared/presentation/format/format';
import { space } from '@/app/shared/presentation/theme/tokens';
import { CushionField, StyleField } from './expense-steps';
import { HowOften, IncomeTypeField, PayDays, VariableFields } from './income-steps';
import { errorFor, type StepProps } from './step-kit';

type Edit = 'ingreso' | 'imprevistos' | 'gastos';
const EVERY = { SEMANAL: msg('Cada semana'), QUINCENAL: msg('Cada quincena'), MENSUAL: msg('Cada mes') };

/** Ingreso, ahorro, pagos fijos e imprevistos en una lista: se toca lo que se quiere cambiar. El historial no se toca. */
export const ProfileEditScreen = () => {
  const userId = useUserId();
  const profile = useProfile();
  const setProfile = useAppStore((s) => s.setProfile);
  const { onboarding, budget, fixedPayments } = useContainer();
  const today = useToday();
  const [edit, setEdit] = useState<Edit | null>(null);
  const [draft, setDraft] = useState<SetupDraft>(() => profileToDraft(profile, today));
  const [errors, setErrors] = useState<StepErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const { data } = useAsync(async () => {
    const [home, payments] = await Promise.all([budget.home(userId, profile), fixedPayments.listFixedPayments(userId)]);
    return { budgetCents: home.budget.budgetCents, payments: payments.filter((p) => p.active).length };
  }, [userId, profile]);

  const open = (what: Edit) => {
    setDraft(profileToDraft(profile, today));
    setErrors({});
    setSaveError(null);
    setEdit(what);
  };
  const update = (patch: Partial<SetupDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
    setSaveError(null);
  };
  const props: StepProps = { draft, update, errors, today };

  const save = async () => {
    // Al pasar de variable a fijo se conserva el porcentaje de ahorro que ya tenía, y al revés.
    const next: SetupDraft =
      draft.incomeType === 'FIJO'
        ? { ...draft, savings: draft.savings ?? { mode: 'PORCENTAJE', value: profile.savings.value } }
        : { ...draft, variableIncome: { availableCents: 0, savingsPercent: profile.savings.mode === 'PORCENTAJE' ? profile.savings.value : 1_000, ...draft.variableIncome } };
    const found = Object.assign({}, ...profileEditSteps(next).map((step) => validateStep(step, next, today))) as StepErrors;
    setErrors(found);
    const [field] = Object.keys(found);
    if (field) {
      setSaveError(errorFor(found, field) ?? null);
      return false;
    }
    setProfile(await onboarding.changeProfile(userId, profile, next));
  };

  const income = profile.fixedIncome;
  const savings = savingsText(profile, monthOf(today));
  return (
    <Screen header={<BackHeader title={t('Ingreso y ahorro')} />} edges={['top', 'bottom']}>
      <View style={{ alignItems: 'center', gap: space.xs, paddingVertical: space.sm }}>
        <AppText muted>{t('Con esto, tu día es de')}</AppText>
        <BigAmount text={formatMoney(data?.budgetCents ?? 0)} size={40} />
      </View>
      <ListGroup>
        <ListRow
          icon="cash-multiple"
          title={t('Recibes')}
          detail={income ? `${t('Ingreso fijo')}, ${t(EVERY[income.schedule.frequency]).toLowerCase()}` : t('Ingreso variable')}
          value={income ? formatMoney(income.amountCents) : undefined}
          onPress={() => open('ingreso')}
        />
        <ListRow icon="piggy-bank-outline" title={t('Ahorras al mes')} detail={savings.detail} value={savings.value} onPress={() => router.push('/meta-ahorro')} />
        <ListRow icon="calendar-sync-outline" title={t('Pagos fijos')} value={data && plural(data.payments, t('pago'), t('pagos'))} onPress={() => router.push('/pagos-fijos')} />
        <ListRow icon="shield-check-outline" title={t('Para imprevistos')} value={formatMoney(profile.cushionCents)} onPress={() => open('imprevistos')} />
        <ListRow icon="repeat" title={t('Tus gastos')} value={profile.expenseStyle === 'FIJOS' ? t('Fijos') : t('Fluctuantes')} onPress={() => open('gastos')} />
      </ListGroup>
      <AppText variant="note" muted style={{ textAlign: 'center' }}>
        {t('Se aplica desde hoy. Tu historial no cambia')}
      </AppText>
      <Sheet
        full={edit === 'ingreso'}
        visible={edit !== null}
        onClose={() => setEdit(null)}
        title={edit === 'ingreso' ? t('Lo que recibes') : edit === 'imprevistos' ? t('Para imprevistos') : t('¿Cómo son tus gastos?')}
      >
        {edit === 'ingreso' && (
          <>
            <IncomeTypeField draft={draft} update={update} />
            {draft.incomeType === 'VARIABLE' ? (
              <VariableFields {...props} />
            ) : (
              <>
                <HowOften draft={draft} update={update} />
                <CentsInput label={t('Monto por cobro')} cents={draft.fixedIncome?.amountCents} onCents={(cents) => update({ fixedIncome: { ...draft.fixedIncome, amountCents: cents ?? undefined } })} error={errorFor(errors, 'monto')} />
                <PayDays {...props} />
              </>
            )}
          </>
        )}
        {edit === 'imprevistos' && (
          <>
            <AppText muted>{t('Un colchón que no cuenta como dinero para gastar')}</AppText>
            <CushionField {...props} />
          </>
        )}
        {edit === 'gastos' && <StyleField {...props} />}
        <ErrorText text={saveError} />
        <SaveButton label={t('Guardar cambios')} savedLabel={t('Cambios guardados')} icon="check" save={save} onSaved={() => setEdit(null)} onError={(e) => setSaveError(describeError(e))} />
      </Sheet>
    </Screen>
  );
};
