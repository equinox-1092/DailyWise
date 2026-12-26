import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Affordability, AffordReason } from '@/app/features/budget/domain/affordability';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { parseAmountInput } from '@/app/shared/domain/money';
import type { TrafficLight } from '@/app/shared/domain/traffic-light';
import { msg, t } from '@/app/shared/i18n';
import { AmountKeypad, applyKey } from '@/app/shared/presentation/components/amount-keypad';
import { ErrorText } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, IconButton, type IconName, IconTile, ListGroup, ListRow, Row, type Tone, toneOf } from '@/app/shared/presentation/components/primitives';
import { Robot, type RobotMood } from '@/app/shared/presentation/components/robot';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { daysText, formatMoney } from '@/app/shared/presentation/format/format';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, motion, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';

const ANSWER: Record<AffordReason, string> = {
  CABE_HOY: msg('Sí te alcanza'),
  AJUSTA_MANANA: msg('Sí, pero ajusta mañana'),
  TOCA_RESERVADO: msg('No te conviene'),
  MANANA_EN_CERO: msg('Hoy no te alcanza'),
  NO_ALCANZA: msg('No te alcanza'),
};
const MOOD: Record<AffordReason, RobotMood> = {
  CABE_HOY: 'celebra',
  AJUSTA_MANANA: 'duda',
  TOCA_RESERVADO: 'triste',
  MANANA_EN_CERO: 'triste',
  NO_ALCANZA: 'desesperado',
};
const LOOK: Record<TrafficLight, { tone: Tone; icon: IconName }> = {
  VERDE: { tone: 'good', icon: 'check-circle-outline' },
  AMARILLO: { tone: 'warn', icon: 'alert-outline' },
  ROJO: { tone: 'bad', icon: 'close-circle-outline' },
};

const explain = (r: Affordability): string => {
  switch (r.reason) {
    case 'CABE_HOY':
      return t('Cabe en lo que te queda hoy.');
    case 'AJUSTA_MANANA':
      return t('Mañana bajarías de {before} a {after} por día.', { before: formatMoney(r.tomorrowBeforeCents), after: formatMoney(r.tomorrowAfterCents) });
    case 'TOCA_RESERVADO':
      return t('Usarías tu ahorro, pagos fijos o colchón.');
    case 'MANANA_EN_CERO':
      return t('Hoy te quedan {amount}. Espera a cobrar.', { amount: formatMoney(Math.max(0, r.remainingTodayCents)) });
    case 'NO_ALCANZA':
      return t('Cuesta más de lo que tienes.');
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
  // Con el teclado a la vista y poca altura, el robot espera a la respuesta.
  const roomy = useWindowDimensions().height >= 780;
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

  const left = result ? result.remainingTodayCents - result.priceCents : 0;
  const enter = reduce
    ? FadeIn.duration(motion.fast)
    : FadeInDown.duration(motion.enter)
        .easing(easeOut)
        .withInitialValues({ opacity: 0, transform: [{ translateY: motion.shift }] });
  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <Row style={{ paddingHorizontal: space.sm, justifyContent: 'space-between' }}>
        <IconButton icon="close" label={t('Cerrar')} onPress={goBack} />
        <AppText variant="title" accessibilityRole="header">
          {t('¿Me alcanza?')}
        </AppText>
        <View style={{ width: 48 }} />
      </Row>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.page, paddingVertical: space.sm, gap: space.md }}>
        {(roomy || result) && (
          <View style={{ alignItems: 'center' }}>
            <Robot mood={result ? MOOD[result.reason] : 'tranquilo'} height={128} />
          </View>
        )}
        <Card style={{ alignItems: 'center', gap: space.xs }}>
          <AppText variant="caption" muted>
            {t('¿Cuánto cuesta?')}
          </AppText>
          <AppText
            variant="display"
            money
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityLabel={t('Precio {amount}', { amount: formatMoney(cents) })}
            color={amount ? c.text : c.textMuted}
          >
            S/ {amount || '0.00'}
          </AppText>
          <AppText variant="caption" muted>
            {t('Es solo una prueba: no se registra.')}
          </AppText>
        </Card>
        {result && (
          <Animated.View entering={enter} style={{ gap: space.md }}>
            <Card tone={LOOK[result.light].tone}>
              <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
                <IconTile icon={LOOK[result.light].icon} tone="surface" round />
                <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
                  <AppText variant="title" color={toneOf(c, LOOK[result.light].tone).fg}>
                    {t(ANSWER[result.reason])}
                  </AppText>
                  <AppText color={toneOf(c, LOOK[result.light].tone).fg}>{explain(result)}</AppText>
                </View>
              </Row>
            </Card>
            <ListGroup>
              <ListRow
                icon="wallet-outline"
                title={left >= 0 ? t('Hoy te quedaría') : t('Hoy te pasarías por')}
                right={
                  <AppText variant="heading" money color={left < 0 ? c.bad : c.text}>
                    {formatMoney(Math.abs(left))}
                  </AppText>
                }
              />
              {streak && streak.current > 0 && (
                <ListRow icon="fire" title={t('Tu racha de {days}', { days: daysText(streak.current) })} value={left >= 0 ? t('Sigue') : t('En riesgo')} />
              )}
            </ListGroup>
          </Animated.View>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: space.page, paddingVertical: space.sm, gap: space.sm }}>
        <ErrorText text={error} />
        {result ? (
          <>
            <Button label={t('Registrar gasto')} icon="plus" onPress={() => router.replace({ pathname: '/registrar', params: { monto: amount } })} />
            <Button label={t('Probar otro monto')} kind="ghost" onPress={() => onKey('CLEAR')} />
          </>
        ) : (
          <>
            <AmountKeypad onKey={onKey} />
            <Button label={t('Ver si me alcanza')} icon="scale-balance" onPress={check} loading={busy} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
};
