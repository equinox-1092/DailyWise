import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { BreakdownSheet } from '@/app/features/budget/presentation/budget-breakdown';
import { StreakRules } from '@/app/features/streaks/presentation/streak-calendar';
import { useAppStore, useProfile, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { Accordion } from '@/app/shared/presentation/components/controls';
import { LoadError } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, ListGroup, ListRow, Screen } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { space } from '@/app/shared/presentation/theme/tokens';

const AUTHOR = 'Matias Diaz (equinox-1092)';

/** Mete 10 000 filas sin deshacer: solo en desarrollo o al compilar con EXPO_PUBLIC_PERF=1 para medir. */
const PERF_TOOL = __DEV__ || process.env.EXPO_PUBLIC_PERF === '1';

/** Herramienta para medir rendimiento. Se abre manteniendo presionada la versión. */
const PerformanceTool = () => {
  const userId = useUserId();
  const profile = useProfile();
  const { dev } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const [seeding, setSeeding] = useState(false);
  const seed = async () => {
    setSeeding(true);
    const started = Date.now();
    try {
      const count = await dev.seedMovements(userId, profile.openingDate);
      invalidate();
      showToast({ message: t('{n} movimientos de prueba en {ms} ms.', { n: count, ms: Date.now() - started }) });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    } finally {
      setSeeding(false);
    }
  };
  return (
    <Card>
      <AppText variant="heading">{t('Pruebas de rendimiento')}</AppText>
      <AppText variant="caption" muted>
        {t('Inserta 10 000 movimientos anteriores a tu saldo inicial: aparecen en el historial, pero no cambian tu saldo ni tu presupuesto.')}
      </AppText>
      <Button label={t('Generar 10 000 movimientos')} kind="neutral" onPress={() => void seed()} loading={seeding} />
    </Card>
  );
};

export const HelpScreen = () => {
  const userId = useUserId();
  const profile = useProfile();
  const { budget } = useContainer();
  const [formula, setFormula] = useState(false);
  const [dev, setDev] = useState(false);
  const { data: home, error, reload } = useAsync(() => budget.home(userId, profile), [userId, profile]);

  return (
    <Screen header={<BackHeader title={t('Ayuda')} />} edges={['top', 'bottom']}>
      <ListGroup>
        <ListRow icon="play-circle-outline" title={t('Cómo funciona')} onPress={() => router.push('/tutorial')} />
      </ListGroup>
      <ListGroup>
        <Accordion title={t('¿De dónde sale mi número?')}>
          <AppText muted>{t('Tomamos tu dinero, restamos ahorro, pagos fijos y colchón, y lo repartimos entre los días que faltan para tu próximo cobro. Si no tienes fecha, entre los próximos 30.')}</AppText>
          {error ? (
            <LoadError text={t('No pudimos cargar tu día.')} onRetry={reload} />
          ) : (
            <Button label={t('Ver con mis números')} icon="calculator-variant-outline" kind="neutral" disabled={!home} onPress={() => setFormula(true)} />
          )}
        </Accordion>
        <Accordion title={t('¿Cómo sumo mi racha?')}>
          <StreakRules />
        </Accordion>
        <Accordion title={t('¿Y si compro con tarjeta?')}>
          <AppText muted>
            {t('El día de la compra cuentan en tu límite, solo la primera cuota. Tu saldo baja cuando registras el pago de la tarjeta; hasta entonces apartamos ese dinero.')}
          </AppText>
          <Button label={t('Ir a mis tarjetas')} icon="credit-card-clock-outline" kind="neutral" onPress={() => router.push('/tarjetas')} />
        </Accordion>
        <Accordion title={t('¿Dónde están mis datos?')}>
          <AppText muted>{t('Solo en este teléfono. Si lo pierdes o borras la app, se pierden. Crea un respaldo y guárdalo en otro lugar.')}</AppText>
          <Button label={t('Ir a respaldo')} icon="cloud-lock-outline" kind="neutral" onPress={() => router.push('/respaldo')} />
        </Accordion>
        <Accordion title={t('Olvidé mi contraseña')}>
          <AppText muted>{t('No se puede recuperar: no hay servidor. Crea otra cuenta y restaura tu respaldo.')}</AppText>
        </Accordion>
      </ListGroup>
      <AppText variant="caption" muted onLongPress={PERF_TOOL ? () => setDev(true) : undefined} style={{ textAlign: 'center', paddingVertical: space.md }}>
        {t('DailyWise {version}, de {name}', { version: Constants.expoConfig?.version ?? '', name: AUTHOR })}
      </AppText>
      {dev && <PerformanceTool />}
      {home && <BreakdownSheet budget={home.budget} savedCents={home.savings.savedBeforeTodayCents} today={home} visible={formula} onClose={() => setFormula(false)} />}
    </Screen>
  );
};
