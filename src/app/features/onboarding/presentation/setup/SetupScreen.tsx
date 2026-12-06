import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { profileToDraft } from '@/app/features/onboarding/application/onboarding';
import {
  profileEditSteps,
  type SetupDraft,
  type SetupStep,
  type StepErrors,
  setupSteps,
  validateStep,
} from '@/app/features/onboarding/domain/setup-draft';
import { applyStepDefaults } from '@/app/features/onboarding/domain/setup-preview';
import { ProgressBar } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { BalanceStep, CushionStep, EstimatesStep, FixedPaymentsStep, SavingsStep } from './expense-steps';
import { ExpenseStyleStep, FixedIncomeStep, IncomeTypeStep, VariableIncomeStep } from './income-steps';
import type { StepProps } from './step-kit';
import { SummaryStep } from './SummaryStep';

const STEP_VIEWS: Record<Exclude<SetupStep, 'RESUMEN'>, (p: StepProps) => React.ReactNode> = {
  TIPO_INGRESO: IncomeTypeStep,
  TIPO_GASTO: ExpenseStyleStep,
  INGRESO_FIJO: FixedIncomeStep,
  INGRESO_VARIABLE: VariableIncomeStep,
  PAGOS_FIJOS: FixedPaymentsStep,
  ESTIMADOS: EstimatesStep,
  COLCHON: CushionStep,
  SALDO: BalanceStep,
  META: SavingsStep,
};

/**
 * Configuración guiada: una pregunta por pantalla, avance visible y guardado automático
 * para retomarla si se cierra la app. Con ?modo=editar cambia el perfil sin borrar historial.
 */
export const SetupScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const { onboarding, budget, notifier } = useContainer();
  const currentProfile = useAppStore((s) => s.profile);
  const setProfile = useAppStore((s) => s.setProfile);
  const { modo } = useLocalSearchParams<{ modo?: string }>();
  const editing = modo === 'editar' && currentProfile !== null;
  const today = budget.today();

  const [draft, setDraft] = useState<SetupDraft | null>(() => (editing ? profileToDraft(currentProfile, today) : null));
  const [step, setStep] = useState<SetupStep>('TIPO_INGRESO');
  const [errors, setErrors] = useState<StepErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (editing) return;
    onboarding.getDraft(userId).then((saved) => {
      setDraft(saved?.draft ?? {});
      if (saved) setStep(saved.step);
    });
    // Solo al montar: el borrador local manda desde aquí.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!draft) return null;
  const steps = editing ? profileEditSteps(draft) : setupSteps(draft);
  const index = Math.max(0, steps.indexOf(step));
  const isSummary = step === 'RESUMEN';

  const update = (patch: Partial<SetupDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
  };

  const goTo = (next: SetupStep) => {
    const withDefaults = applyStepDefaults(next, draft, today);
    setDraft(withDefaults);
    setStep(next);
    setErrors({});
    if (!editing) void onboarding.saveDraft(userId, next, withDefaults);
  };

  const finish = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      // Antes de programar recordatorios: el permiso se pide solo si hay algo que recordar.
      const needsReminders = draft.incomeType === 'FIJO' || (draft.fixedPayments ?? []).length > 0;
      if (needsReminders) await notifier.ensurePermission().catch(() => false);
      const profile = editing
        ? await onboarding.changeProfile(userId, currentProfile, draft)
        : await onboarding.completeSetup(userId, draft);
      setProfile(profile);
      if (editing) router.back();
      else router.replace('/');
    } catch (e) {
      setSaveError(describeError(e));
      setSaving(false);
    }
  };

  const next = () => {
    const found = validateStep(step, draft, today);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    if (isSummary) void finish();
    else goTo(steps[index + 1]);
  };

  const back = () => {
    if (index > 0) goTo(steps[index - 1]);
    else if (editing) router.back();
  };

  const StepView = isSummary ? null : STEP_VIEWS[step];
  const props: StepProps = { draft, update, errors, today, editing };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Screen>
        <View style={{ gap: space.sm }}>
          <AppText variant="caption" muted>
            {editing ? 'Cambiar perfil' : 'Configuración inicial'} · Paso {index + 1} de {steps.length}
          </AppText>
          <ProgressBar ratio={(index + 1) / steps.length} light="VERDE" />
        </View>
        {StepView ? <StepView key={step} {...props} /> : <SummaryStep {...props} goTo={goTo} editing={editing} />}
        {Object.keys(errors).length > 0 && (
          <AppText color={c.bad} accessibilityLiveRegion="polite">
            Revisa los campos marcados para continuar.
          </AppText>
        )}
        {saveError && <AppText color={c.bad}>{saveError}</AppText>}
        <Row>
          {(index > 0 || editing) && <Button label="Atrás" kind="secondary" onPress={back} style={{ flex: 1 }} />}
          <Button
            label={isSummary ? (editing ? 'Guardar cambios' : 'Empezar a usar DailyWise') : 'Continuar'}
            onPress={next}
            loading={saving}
            style={{ flex: 2 }}
          />
        </Row>
      </Screen>
    </KeyboardAvoidingView>
  );
};
