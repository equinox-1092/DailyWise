import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, useWindowDimensions, View } from 'react-native';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { resumePage, SETUP_PAGES, type SetupDraft, type SetupPage, STEP_OF, type StepErrors, validatePage } from '@/app/features/onboarding/domain/setup-draft';
import { withSuggestions } from '@/app/features/onboarding/domain/setup-preview';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer, useToday } from '@/app/main/session/container-context';
import { parseAmountInput } from '@/app/shared/domain/money';
import { t } from '@/app/shared/i18n';
import { AmountKeypad, applyKey } from '@/app/shared/presentation/components/amount-keypad';
import { BigAmount } from '@/app/shared/presentation/components/day-ring';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Icon, IconButton, Press, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { centsToInput, typedMoney } from '@/app/shared/presentation/format/format';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { WhatIsInside } from './balance-step';
import { PaymentsPage, StyleField } from './expense-steps';
import { HowOften, IncomeTypeField, PayDays, VariableFields } from './income-steps';
import { NumberPage } from './NumberPage';
import { errorFor, Question, SubTitle } from './step-kit';

/** Las tres preguntas; la cuarta pantalla es la respuesta. */
const QUESTIONS = SETUP_PAGES.length - 1;

const Progress = ({ at }: { at: number }) => {
  const c = useTheme();
  return (
    <View accessible accessibilityLabel={t('Paso {n} de {total}', { n: at + 1, total: QUESTIONS })} style={{ flex: 1, flexDirection: 'row', gap: space.xs + 2 }}>
      {Array.from({ length: QUESTIONS }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: i <= at ? c.primary : c.track }} />
      ))}
    </View>
  );
};

/** Guarda el teclado para ver lo que tapa, y lo devuelve. */
const KeypadToggle = ({ open, onPress }: { open: boolean; onPress: () => void }) => {
  const c = useTheme();
  return (
    <Press accessibilityState={{ expanded: open }} onPress={onPress} hitSlop={{ top: space.sm, bottom: space.xs }} style={{ minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs }}>
      <Icon name={open ? 'chevron-down' : 'chevron-up'} size={22} color={c.textMuted} />
      <AppText variant="label" muted>
        {open ? t('Ocultar teclado') : t('Mostrar teclado')}
      </AppText>
    </Press>
  );
};

const START: SetupDraft = { incomeType: 'FIJO', fixedIncome: { frequency: 'MENSUAL' } };

const amountOf = (page: SetupPage, d: SetupDraft) => (page === 'INGRESO' ? d.fixedIncome?.amountCents : d.incomeType === 'VARIABLE' ? d.variableIncome?.availableCents : d.openingBalanceCents);

/** Primeros pasos: tres preguntas y tu número. Se guarda sola en cada paso, para seguir donde quedó si se cierra la app. */
export const SetupScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const { onboarding, notifier } = useContainer();
  const setProfile = useAppStore((s) => s.setProfile);
  const setRestoring = useAppStore((s) => s.setRestoring);
  const today = useToday();
  const { height } = useWindowDimensions();

  const [answers, setAnswers] = useState<SetupDraft | null>(null);
  const [page, setPage] = useState<SetupPage>('INGRESO');
  const [forward, setForward] = useState(true);
  const [errors, setErrors] = useState<StepErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  // Texto del monto mientras se escribe: "12." no se pierde. El teclado se guarda para dar sitio a los días de cobro.
  const [typed, setTyped] = useState('');
  const [typing, setTyping] = useState(true);
  // Se aplica cuando el botón termina su animación: hacerlo antes desmontaría la pantalla.
  const done = useRef<FinancialProfile>(undefined);

  const show = (next: SetupPage, d: SetupDraft) => {
    setPage(next);
    setTyped(centsToInput(amountOf(next, d)));
    setTyping(amountOf(next, d) === undefined);
    setErrors({});
    setSaveError(null);
  };
  useEffect(() => {
    const open = (d: SetupDraft, at: SetupPage) => {
      setAnswers(d);
      show(at, d);
    };
    onboarding.getDraft(userId).then(
      (saved) => open(saved?.draft.incomeType ? saved.draft : START, saved ? resumePage(saved.step, withSuggestions(saved.draft, today), today) : 'INGRESO'),
      () => open(START, 'INGRESO'),
    );
    // Solo al montar: el borrador local manda desde aquí.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const index = SETUP_PAGES.indexOf(page);
  const goTo = (next: SetupPage, d = answers) => {
    if (!d) return;
    setForward(SETUP_PAGES.indexOf(next) > index);
    show(next, d);
    void onboarding.saveDraft(userId, STEP_OF[next], d);
  };

  const variable = answers?.incomeType === 'VARIABLE';
  const asksAmount = page === 'SALDO' || (page === 'INGRESO' && !variable);

  // El botón Atrás del teléfono guarda el teclado y luego retrocede una pregunta; no sale de los primeros pasos.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (asksAmount && typing) {
        setTyping(false);
        return true;
      }
      if (index === 0) return false;
      goTo(SETUP_PAGES[index - 1]);
      return true;
    });
    return () => sub.remove();
  });

  if (!answers) return null;

  const draft = withSuggestions(answers, today);
  const update = (patch: Partial<SetupDraft>) => {
    setAnswers((d) => ({ ...d, ...patch }));
    setErrors({});
  };
  const setAmount = (text: string) => {
    setTyped(text);
    const cents = parseAmountInput(text) ?? undefined;
    if (page === 'INGRESO') update({ fixedIncome: { ...answers.fixedIncome, amountCents: cents } });
    else if (variable) update({ variableIncome: { ...answers.variableIncome, availableCents: cents } });
    else update({ openingBalanceCents: cents });
  };
  const next = () => {
    const found = validatePage(page, draft, today);
    // Con el monto listo, el teclado deja ver las preguntas que tapa.
    if (Object.keys(found).length === 0) return page === 'SALDO' && typing ? setTyping(false) : goTo(SETUP_PAGES[index + 1]);
    setErrors(found);
    // Falta algo que el teclado tapa.
    if (!found.monto && !found.saldo) setTyping(false);
  };
  const finish = async () => {
    setSaveError(null);
    const found = validatePage('NUMERO', draft, today);
    setErrors(found);
    const [field] = Object.keys(found);
    if (field) {
      setSaveError(errorFor(found, field) ?? null);
      return false;
    }
    done.current = await onboarding.completeSetup(userId, draft);
  };

  const props = { draft: answers, update, errors, today };
  const figure = (
    <Press accessibilityLabel={t('Cambiar el monto, {amount}', { amount: typedMoney(typed) })} onPress={() => setTyping(true)} style={{ minHeight: 72, justifyContent: 'center' }}>
      <BigAmount text={typedMoney(typed)} size={64} color={typed ? c.text : c.textMuted} />
    </Press>
  );
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <Screen
        page={{ id: page, forward }}
        edges={['top', 'bottom']}
        header={
          <Row style={{ paddingHorizontal: space.sm, minHeight: 56 }}>
            {index > 0 ? <IconButton icon="arrow-left" label={t('Atrás')} onPress={() => goTo(SETUP_PAGES[index - 1])} /> : <IconButton icon="backup-restore" label={t('Tengo un respaldo')} onPress={() => {
                setRestoring(true);
                router.push('/bienvenida');
              }} />}
            {page !== 'NUMERO' && <Progress at={index} />}
            <View style={{ width: 48 }} />
          </Row>
        }
        footer={
          page === 'NUMERO' ? (
            <>
              <ErrorText text={saveError} />
              <SaveButton
                label={t('Ir a mi día')}
                savedLabel={t('Todo listo')}
                save={finish}
                onSaved={() => {
                  if (!done.current) return;
                  // El guardia de rutas lleva a Inicio; el permiso se pide después, y solo si hay algo que recordar.
                  setProfile(done.current);
                  if (!variable || (draft.fixedPayments ?? []).length > 0) {
                    void notifier
                      .ensurePermission()
                      .then(() => onboarding.refreshReminders(userId))
                      .catch(() => undefined);
                  }
                }}
                onError={(e) => setSaveError(describeError(e))}
              />
            </>
          ) : (
            <>
              {asksAmount && <KeypadToggle open={typing} onPress={() => setTyping(!typing)} />}
              {asksAmount && typing && <AmountKeypad compact={height < 700} onKey={(k) => setAmount(applyKey(typed, k))} />}
              <Button label={page === 'SALDO' && !typing ? t('Ver mi número') : t('Seguir')} onPress={next} />
              {page === 'PAGOS' && (answers.fixedPayments ?? []).length === 0 && <Button label={t('No pago nada fijo')} kind="ghost" onPress={next} />}
            </>
          )
        }
      >
        {page === 'INGRESO' && (
          <>
            <Question title={t('¿Cuánto recibes?')} help={variable ? t('Tu número saldrá de lo que tengas hoy') : undefined} />
            {!variable && figure}
            <ErrorText text={!variable ? errorFor(errors, 'monto') : null} />
            <IncomeTypeField draft={answers} update={update} />
            {variable ? (
              <VariableFields {...props} />
            ) : (
              <>
                <HowOften
                  draft={answers}
                  update={(patch) => {
                    update(patch);
                    // Con el monto puesto, lo que sigue son los días: el teclado les deja el sitio.
                    if (typed) setTyping(false);
                  }}
                />
                <PayDays {...props} />
              </>
            )}
          </>
        )}
        {page === 'PAGOS' && (
          <>
            <PaymentsPage {...props} />
            {/* Marca lo que se deduce de los pagos hasta que la persona elige. */}
            <SubTitle text={t('¿Cómo son tus gastos?')} />
            <StyleField draft={draft} update={update} />
          </>
        )}
        {page === 'SALDO' && (
          <>
            <Question title={t('¿Cuánto tienes hoy?')} />
            {figure}
            <ErrorText text={errorFor(errors, 'saldo')} />
            <AppText muted style={{ textAlign: 'center' }}>
              {t('Efectivo, bancos, Yape y Plin')}
            </AppText>
            <WhatIsInside {...props} />
          </>
        )}
        {page === 'NUMERO' && <NumberPage {...props} draft={draft} answers={answers} goTo={goTo} />}
      </Screen>
    </KeyboardAvoidingView>
  );
};
