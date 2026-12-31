import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Affordability, AffordReason } from '@/app/features/budget/domain/affordability';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { parseAmountInput } from '@/app/shared/domain/money';
import type { TrafficLight } from '@/app/shared/domain/traffic-light';
import { msg, t } from '@/app/shared/i18n';
import { applyKey, KeypadPanel, TypedAmount, useKeypad } from '@/app/shared/presentation/components/amount-keypad';
import { CloseHeader } from '@/app/shared/presentation/components/BackHeader';
import { DayRing } from '@/app/shared/presentation/components/day-ring';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { AppText, Button } from '@/app/shared/presentation/components/primitives';
import { Robot, type RobotMood } from '@/app/shared/presentation/components/robot';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, motion, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';

const ANSWER: Record<AffordReason, string> = {
  CABE_HOY: msg('Sí te alcanza'),
  DEL_SOBRANTE: msg('Sí te alcanza'),
  AJUSTA_MANANA: msg('Sí, pero ajusta mañana'),
  TOCA_RESERVADO: msg('No te conviene'),
  MANANA_EN_CERO: msg('Hoy no te alcanza'),
  NO_ALCANZA: msg('No te alcanza'),
};
const MOOD: Record<AffordReason, RobotMood> = {
  CABE_HOY: 'celebra',
  DEL_SOBRANTE: 'feliz',
  AJUSTA_MANANA: 'duda',
  TOCA_RESERVADO: 'triste',
  MANANA_EN_CERO: 'triste',
  NO_ALCANZA: 'desesperado',
};
const COLOR: Record<TrafficLight, 'good' | 'warn' | 'bad'> = { VERDE: 'good', AMARILLO: 'warn', ROJO: 'bad' };

const explain = (r: Affordability, hasStreak: boolean): string => {
  const left = { amount: formatMoney(Math.max(0, r.remainingTodayCents)) };
  switch (r.reason) {
    case 'CABE_HOY': {
      const after = { amount: formatMoney(r.remainingTodayCents - r.priceCents) };
      return hasStreak ? t('Hoy te quedarían {amount} y tu racha sigue', after) : t('Hoy te quedarían {amount}', after);
    }
    case 'DEL_SOBRANTE': {
      const spare = { amount: formatMoney(r.surplusCents) };
      return hasStreak ? t('Sale de los {amount} que te iban a sobrar y tu racha sigue', spare) : t('Sale de los {amount} que te iban a sobrar', spare);
    }
    case 'AJUSTA_MANANA': {
      const change = { before: formatMoney(r.tomorrowBeforeCents), after: formatMoney(r.tomorrowAfterCents) };
      return hasStreak ? t('Tu día bajaría de {before} a {after} y tu racha queda en riesgo', change) : t('Tu día bajaría de {before} a {after}', change);
    }
    case 'TOCA_RESERVADO':
      return t('Usarías tu ahorro o el dinero de tus pagos fijos');
    case 'MANANA_EN_CERO':
      return hasStreak ? t('Hoy te quedan {amount}. Si esperas a cobrar, cuidas tu racha', left) : t('Hoy te quedan {amount}. Mejor espera a cobrar', left);
    case 'NO_ALCANZA':
      return t('Cuesta más de lo que tienes');
  }
};

/** Simula una compra sin registrarla: nada se guarda. */
export const AffordScreen = () => {
  const c = useTheme();
  const goBack = useGoBack();
  const reduce = useReduceMotion();
  const userId = useUserId();
  const profile = useProfile();
  const streak = useAppStore((s) => s.streak);
  const { budget } = useContainer();
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<Affordability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const keypad = useKeypad();
  const { width, height } = useWindowDimensions();
  const home = useAsync(() => budget.home(userId, profile), [budget, userId, profile]).data;
  const cents = parseAmountInput(amount) ?? 0;

  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await budget.canIAfford(userId, profile, cents));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const onKey = (key: string) => {
    setAmount((a) => applyKey(a, key));
    setResult(null);
    setError(null);
  };

  const enter = reduce
    ? FadeIn.duration(motion.fast)
    : FadeInDown.duration(motion.enter)
        .easing(easeOut)
        .withInitialValues({ opacity: 0, transform: [{ translateY: motion.shift }] });
  // El aro se achica antes que el teclado.
  const ring = Math.max(176, Math.min(284, width - 2 * space.page, height - 480));
  const budgetCents = home?.budget.budgetCents ?? 0;
  const leftCents = result ? result.remainingTodayCents - result.priceCents : (home?.remainingCents ?? 0);
  const yes = result !== null && result.light !== 'ROJO';
  const register = () => router.replace({ pathname: '/registrar', params: { monto: amount } });
  const again = () => onKey('CLEAR');
  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <CloseHeader title={t('¿Me alcanza?')} onClose={goBack} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: result ? 'center' : undefined, paddingHorizontal: space.page, paddingVertical: space.sm, gap: space.xl }}>
        {/* Al responder, el aro baja hasta lo que quedaría. */}
        <DayRing size={ring} ratio={budgetCents > 0 ? leftCents / budgetCents : 0}>
          {result ? (
            <Robot mood={MOOD[result.reason]} height={ring * 0.58} />
          ) : (
            <>
              <AppText muted>{t('Si gasto')}</AppText>
              <TypedAmount typed={amount} width={ring * 0.68} keypad={keypad} />
              <AppText variant="note" muted money>
                {home ? t('de {amount}', { amount: formatMoney(Math.max(0, home.remainingCents)) }) : ' '}
              </AppText>
            </>
          )}
        </DayRing>
        {result && (
          <Animated.View entering={enter} accessibilityLiveRegion="polite" style={{ gap: space.sm }}>
            <AppText variant="hero" color={c[COLOR[result.light]]} accessibilityRole="header" style={s.center}>
              {t(ANSWER[result.reason])}
            </AppText>
            <AppText variant="row" money style={s.center}>
              {explain(result, (streak?.current ?? 0) > 0)}
            </AppText>
          </Animated.View>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: space.page, paddingVertical: space.sm, gap: result ? space.xs : space.md }}>
        <ErrorText text={error} />
        {result ? (
          <>
            <Button label={yes ? t('Registrar gasto') : t('Probar otro monto')} icon={yes ? 'plus' : undefined} onPress={yes ? register : again} />
            <Button label={yes ? t('Probar otro monto') : t('Registrar igual')} kind="ghost" onPress={yes ? again : register} />
          </>
        ) : (
          <>
            <KeypadPanel keypad={keypad} onKey={onKey} />
            <Button label={t('Preguntar')} onPress={check} loading={busy} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
};

const s = StyleSheet.create({ center: { textAlign: 'center' } });
