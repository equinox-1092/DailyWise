import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Affordability, AffordReason } from '@/app/features/budget/domain/affordability';
import { useProfile, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { parseAmountInput } from '@/app/shared/domain/money';
import { AmountKeypad, applyKey } from '@/app/shared/presentation/components/amount-keypad';
import { StatusPill } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, IconButton, Row } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';

const PILL: Record<AffordReason, string> = {
  CABE_HOY: 'Sí te alcanza',
  AJUSTA_MANANA: 'Te alcanza, pero ajusta mañana',
  TOCA_RESERVADO: 'No te conviene',
  MANANA_EN_CERO: 'Hoy no te alcanza',
  NO_ALCANZA: 'No te alcanza',
};

const explain = (r: Affordability): string => {
  switch (r.reason) {
    case 'CABE_HOY':
      return `Entra en lo que te queda hoy. Te quedarían ${formatMoney(r.remainingTodayCents - r.priceCents)} para el resto del día.`;
    case 'AJUSTA_MANANA':
      return `Hoy te quedan ${formatMoney(Math.max(0, r.remainingTodayCents))}. Si lo compras, tu presupuesto de mañana bajaría de ${formatMoney(r.tomorrowBeforeCents)} a ${formatMoney(r.tomorrowAfterCents)} por día.`;
    case 'TOCA_RESERVADO':
      return 'Para pagarlo usarías dinero que separaste para tu ahorro, tus pagos fijos o tu colchón. Tu presupuesto de mañana quedaría en S/ 0.00.';
    case 'MANANA_EN_CERO':
      return `Hoy te quedan ${formatMoney(Math.max(0, r.remainingTodayCents))}, y tu presupuesto de mañana ya está en S/ 0.00 hasta que registres tu próximo ingreso. Espera a cobrar.`;
    case 'NO_ALCANZA':
      return 'Cuesta más que todo el dinero que tienes disponible ahora.';
  }
};

/** Simula una compra sin registrarla: nada se guarda. */
export const AffordScreen = () => {
  const c = useTheme();
  const userId = useUserId();
  const profile = useProfile();
  const { budget } = useContainer();
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<Affordability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <Row style={{ paddingHorizontal: space.sm, justifyContent: 'space-between' }}>
        <IconButton icon="close" label="Cerrar" onPress={() => router.back()} />
        <AppText variant="heading">¿Me alcanza?</AppText>
        <View style={{ width: 48 }} />
      </Row>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <AppText muted>¿Cuánto cuesta lo que quieres comprar hoy? Es solo una prueba: no se registra nada.</AppText>
        <AppText variant="display" money accessibilityLabel={`Precio ${formatMoney(cents)}`} color={amount ? c.text : c.textMuted}>
          S/ {amount || '0'}
        </AppText>
        {result && (
          <Card>
            <StatusPill light={result.light} text={PILL[result.reason]} />
            <AppText accessibilityLiveRegion="polite">{explain(result)}</AppText>
            <Button
              label="Registrar este gasto"
              kind="secondary"
              icon="plus"
              onPress={() => router.replace({ pathname: '/registrar', params: { monto: amount } })}
            />
          </Card>
        )}
      </ScrollView>
      <View style={{ padding: space.lg, paddingTop: space.sm, gap: space.sm }}>
        {error && (
          <AppText color={c.bad} accessibilityLiveRegion="polite">
            {error}
          </AppText>
        )}
        <AmountKeypad onKey={onKey} />
        <Button label="Ver si me alcanza" icon="scale-balance" onPress={check} loading={busy} disabled={cents <= 0} />
      </View>
    </SafeAreaView>
  );
};
