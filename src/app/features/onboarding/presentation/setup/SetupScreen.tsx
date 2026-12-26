import { useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, View } from 'react-native';
import { type SetupDraft, type SetupStep, type StepErrors, setupSteps, validateStep } from '@/app/features/onboarding/domain/setup-draft';
import { applyStepDefaults } from '@/app/features/onboarding/domain/setup-preview';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer, useToday } from '@/app/main/session/container-context';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { t } from '@/app/shared/i18n';
import { ErrorText, ProgressBar } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, IconButton, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';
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

/** Configuración guiada: una pregunta por pantalla, avance visible y guardado automático para retomarla si se cierra la app. */
export const SetupScreen = () => {
  const goBack = useGoBack();
  const c = useTheme();
  const userId = useUserId();
  const { onboarding, notifier } = useContainer();
  const setProfile = useAppStore((s) => s.setProfile);
  const today = useToday();

  const [draft, setDraft] = useState<SetupDraft | null>(null);
  const [step, setStep] = useState<SetupStep>('TIPO_INGRESO');
  const [forward, setForward] = useState(true);
  const [errors, setErrors] = useState<StepErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  // Se aplica cuando el botón termina su animación: hacerlo antes desmontaría la pantalla.
  const done = useRef<FinancialProfile>(undefined);

  useEffect(() => {
    onboarding.getDraft(userId).then(
      (saved) => {
        setDraft(saved?.draft ?? {});
        if (saved) setStep(saved.step);
      },
      () => setDraft({}),
    );
    // Solo al montar: el borrador local manda desde aquí.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const steps = setupSteps(draft ?? {});
  const index = Math.max(0, steps.indexOf(step));
  const isSummary = step === 'RESUMEN';

  const goTo = (next: SetupStep) => {
    if (!draft) return;
    const withDefaults = applyStepDefaults(next, draft, today);
    setForward(steps.indexOf(next) > index);
    setDraft(withDefaults);
    setStep(next);
    setErrors({});
    setSaveError(null);
    void onboarding.saveDraft(userId, next, withDefaults);
  };
  const back = () => {
    if (index > 0) goTo(steps[index - 1]);
    else goBack();
  };

  // El botón Atrás del teléfono retrocede una pregunta, no sale de la configuración.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (index === 0) return false;
      back();
      return true;
    });
    return () => sub.remove();
  });

  if (!draft) return null;

  const update = (patch: Partial<SetupDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
  };
  const next = () => {
    const found = validateStep(step, draft, today);
    setErrors(found);
    if (Object.keys(found).length === 0) goTo(steps[index + 1]);
  };
  const finish = async () => {
    setSaveError(null);
    done.current = await onboarding.completeSetup(userId, draft);
  };

  const StepView = isSummary ? null : STEP_VIEWS[step];
  const props: StepProps = { draft, update, errors, today };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <Screen
        page={{ id: step, forward }}
        edges={['top', 'bottom']}
        header={
          <View style={{ paddingHorizontal: space.page, paddingBottom: space.sm }}>
            <Row style={{ justifyContent: 'space-between', marginLeft: -space.md }}>
              <IconButton icon="arrow-left" label={t('Atrás')} onPress={back} />
              <AppText variant="caption" muted>
                {t('{n} de {total}', { n: index + 1, total: steps.length })}
              </AppText>
            </Row>
            <ProgressBar ratio={(index + 1) / steps.length} />
          </View>
        }
        footer={
          <>
            <ErrorText text={saveError ?? (Object.keys(errors).length > 0 ? t('Revisa los campos marcados.') : null)} />
            {isSummary ? (
              <SaveButton
                label={t('Listo')}
                savedLabel={t('Todo listo')}
                icon="check"
                save={finish}
                onSaved={() => {
                  if (!done.current) return;
                  // El guardia de rutas lleva a Inicio; el permiso se pide después, y solo si hay algo que recordar.
                  setProfile(done.current);
                  if (draft.incomeType === 'FIJO' || (draft.fixedPayments ?? []).length > 0) {
                    void notifier
                      .ensurePermission()
                      .then(() => onboarding.refreshReminders(userId))
                      .catch(() => undefined);
                  }
                }}
                onError={(e) => setSaveError(describeError(e))}
              />
            ) : (
              <Button label={t('Siguiente')} trailing="arrow-right" onPress={next} />
            )}
          </>
        }
      >
        <View style={{ gap: space.lg }}>{StepView ? <StepView {...props} /> : <SummaryStep {...props} goTo={goTo} />}</View>
      </Screen>
    </KeyboardAvoidingView>
  );
};
