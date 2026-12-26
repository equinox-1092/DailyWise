import { useState } from 'react';
import { KeyboardAvoidingView } from 'react-native';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import { profileEditSteps, type SetupDraft, type StepErrors, validateStep } from '@/app/features/onboarding/domain/setup-draft';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useContainer, useToday } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ErrorText, Notice } from '@/app/shared/presentation/components/feedback';
import { OptionCard } from '@/app/shared/presentation/components/inputs';
import { AppText, Card, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';
import { CushionField } from './expense-steps';
import { FixedIncomeFields, VariableIncomeFields } from './income-steps';
import { errorFor, type StepProps } from './step-kit';

/** Cambiar el perfil financiero en una sola pantalla. El historial no se toca. */
export const ProfileEditScreen = () => {
  const goBack = useGoBack();
  const c = useTheme();
  const userId = useUserId();
  const profile = useProfile();
  const setProfile = useAppStore((s) => s.setProfile);
  const { onboarding } = useContainer();
  const today = useToday();
  const [draft, setDraft] = useState<SetupDraft>(() => profileToDraft(profile, today));
  const [errors, setErrors] = useState<StepErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  const update = (patch: Partial<SetupDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
    setSaveError(null);
  };
  const props: StepProps = { draft, update, errors, today, editing: true };
  const fixed = draft.incomeType === 'FIJO';

  const save = async () => {
    // Al pasar de variable a fijo se conserva el porcentaje de ahorro que ya tenía.
    const next: SetupDraft = fixed ? { ...draft, savings: draft.savings ?? { mode: 'PORCENTAJE', value: profile.savings.value } } : draft;
    const found = Object.assign({}, ...profileEditSteps(next).map((step) => validateStep(step, next, today))) as StepErrors;
    setErrors(found);
    if (Object.keys(found).length > 0) return false;
    setProfile(await onboarding.changeProfile(userId, profile, next));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <Screen
        header={<BackHeader title={t('Mi perfil')} />}
        edges={['top', 'bottom']}
        footer={
          <>
            <ErrorText text={saveError ?? errorFor(errors, 'meta') ?? (Object.keys(errors).length > 0 ? t('Revisa los campos marcados.') : null)} />
            <SaveButton
              label={t('Guardar cambios')}
              savedLabel={t('Cambios guardados')}
              icon="check"
              save={save}
              onSaved={goBack}
              onError={(e) => setSaveError(describeError(e))}
            />
          </>
        }
      >
        <AppText variant="heading" accessibilityRole="header">
          {t('Tu ingreso')}
        </AppText>
        <Row gap={space.md} style={{ alignItems: 'stretch' }}>
          <OptionCard
            compact
            title={t('Fijo')}
            example={t('Sueldo o monto mensual')}
            icon="calendar-check-outline"
            selected={fixed}
            onPress={() => update({ incomeType: 'FIJO' })}
          />
          <OptionCard
            compact
            title={t('Variable')}
            example={t('Cambia cada vez')}
            icon="chart-line-variant"
            selected={!fixed}
            onPress={() => update({ incomeType: 'VARIABLE' })}
          />
        </Row>
        <Card>{fixed ? <FixedIncomeFields {...props} /> : <VariableIncomeFields {...props} />}</Card>
        <AppText variant="heading" accessibilityRole="header">
          {t('Tus gastos')}
        </AppText>
        <Row gap={space.md} style={{ alignItems: 'stretch' }}>
          <OptionCard
            compact
            title={t('Mayormente fijos')}
            example={t('Alquiler, servicios, cuotas.')}
            icon="repeat"
            selected={draft.expenseStyle === 'FIJOS'}
            onPress={() => update({ expenseStyle: 'FIJOS' })}
          />
          <OptionCard
            compact
            title={t('Fluctuantes')}
            example={t('Comida, salidas, compras.')}
            icon="swap-vertical"
            selected={draft.expenseStyle === 'FLUCTUANTES'}
            onPress={() => update({ expenseStyle: 'FLUCTUANTES' })}
          />
        </Row>
        <Card>
          <CushionField {...props} />
        </Card>
        <Notice icon="information-outline" text={t('Se aplica desde hoy; tu historial no cambia.')} />
      </Screen>
    </KeyboardAvoidingView>
  );
};
