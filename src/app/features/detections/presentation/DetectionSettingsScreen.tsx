import { type ReactNode, useState } from 'react';
import { Linking, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { Accordion, ToggleRow } from '@/app/shared/presentation/components/controls';
import { EmptyState, LoadError, Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Icon, ListGroup, ListRow, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { usePendingActions } from './use-pending-actions';

const DISCLOSURE: { icon: string; title: string; detail: string }[] = [
  { icon: 'eye-outline', title: msg('Leemos'), detail: msg('Solo los avisos de las apps que elijas, también con DailyWise cerrada') },
  { icon: 'check-circle-outline', title: msg('Guardamos'), detail: msg('Monto, fecha, app y, si aparecen, nombre y motivo') },
  { icon: 'eye-off-outline', title: msg('No guardamos'), detail: msg('El resto del texto se borra al momento') },
  { icon: 'cellphone-lock', title: msg('Se queda aquí'), detail: msg('Nada sale de tu teléfono') },
  { icon: 'account-outline', title: msg('Tú decides'), detail: msg('Nada cuenta hasta que confirmas. Lo apagas cuando quieras') },
];

/** Android bloquea este permiso en las apps que no vienen de una tienda. */
const RestrictedHelp = () => (
  <ListGroup>
    <Accordion title={t('¿Android no te deja?')}>
      <AppText muted>{t('Abre la información de la app, toca el menú ⋮ de arriba y elige "Permitir ajustes restringidos". Luego vuelve a intentarlo.')}</AppText>
      <Button label={t('Abrir información de la app')} icon="open-in-new" kind="neutral" onPress={() => void Linking.openSettings()} />
    </Accordion>
  </ListGroup>
);

const Center = ({ title, body, children }: { title: string; body: string; children: ReactNode }) => (
  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.xl }}>
    {children}
    <AppText variant="headline" accessibilityRole="header" style={{ textAlign: 'center' }}>
      {title}
    </AppText>
    <AppText muted style={{ textAlign: 'center' }}>
      {body}
    </AppText>
  </View>
);

/** Aviso previo, estado del permiso, apps permitidas y borrado. */
export const DetectionSettingsScreen = () => {
  const reduce = useReduceMotion();
  const c = useTheme();
  const userId = useUserId();
  const { detections } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const { discard } = usePendingActions();
  const [explaining, setExplaining] = useState(false);
  const [asking, setAsking] = useState<'pendientes' | 'todo' | null>(null);
  // Al volver de los ajustes de Android la raíz llama a invalidate y esto se vuelve a leer.
  const { data, error, reload } = useAsync(async () => {
    const [status, items] = await Promise.all([detections.status(userId), detections.list(userId)]);
    return { ...status, pending: items.map((i) => i.pending.id) };
  }, [userId]);

  const run = async (action: () => Promise<unknown>, done?: string) => {
    try {
      await action();
      invalidate();
      if (done) showToast({ message: done, tone: 'neutral' });
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
  };

  const header = <BackHeader title={t('Yape, Plin y banco')} />;
  if (!detections.available()) {
    return (
      <Screen header={header} edges={['top', 'bottom']}>
        <EmptyState icon="cellphone-off" title={t('No disponible')} body={t('Este teléfono no permite detectar movimientos.')} />
      </Screen>
    );
  }
  if (!data) {
    return (
      <Screen header={header} edges={['top', 'bottom']}>
        {error ? <LoadError text={t('No pudimos cargar esta pantalla.')} onRetry={reload} /> : <Skeleton parts={['group', 'group']} />}
      </Screen>
    );
  }

  if (!data.enabled) {
    return (
      <Screen
        header={header}
        edges={['top', 'bottom']}
        footer={
          <>
            <Row gap={space.md} style={{ paddingBottom: space.sm }}>
              <Icon name="shield-check-outline" size={24} color={c.textMuted} />
              <AppText variant="note" muted style={{ flex: 1 }}>
                {t('Leemos solo avisos de pago y nada sale de tu teléfono')}
              </AppText>
            </Row>
            <Button
              label={t('Activar')}
              onPress={() =>
                void run(async () => {
                  await detections.enable(userId);
                  if (!data.granted) detections.openPermission();
                })
              }
            />
            <Button label={t('Qué leemos y qué guardamos')} kind="ghost" onPress={() => setExplaining(true)} />
          </>
        }
      >
        <Center title={t('Tus pagos se anotan solos')} body={t('Tú solo confirmas en qué fue')}>
          <Animated.View entering={reduce ? undefined : FadeInDown.duration(420).delay(200).easing(easeOut)} style={{ alignSelf: 'stretch', paddingHorizontal: space.lg, marginBottom: space.lg }}>
            <Card>
              <Row gap={space.md}>
                <Icon name="cellphone-check" size={28} color={c.primary} />
                <View style={{ flex: 1 }}>
                  <AppText variant="heading" money>
                    {t('Yape, {amount}', { amount: formatMoney(1_800) })}
                  </AppText>
                  <AppText variant="caption" muted>
                    {t('Bodega Rosita')}
                  </AppText>
                </View>
                <Icon name="check-circle" size={26} color={c.good} />
              </Row>
            </Card>
          </Animated.View>
        </Center>
        <Sheet visible={explaining} onClose={() => setExplaining(false)} title={t('Qué leemos y qué guardamos')}>
          {DISCLOSURE.map((d) => (
            <Row key={d.title} gap={space.lg} style={{ alignItems: 'flex-start' }}>
              <Icon name={d.icon} size={26} />
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="heading">{t(d.title)}</AppText>
                <AppText variant="note" muted>
                  {t(d.detail)}
                </AppText>
              </View>
            </Row>
          ))}
          <AppText variant="note" muted>
            {t('Al activar, Android te pedirá permitir el acceso a notificaciones')}
          </AppText>
          <Button label={t('Entendido')} onPress={() => setExplaining(false)} />
        </Sheet>
      </Screen>
    );
  }

  return (
    <Screen header={header} edges={['top', 'bottom']}>
      {data.granted ? (
        <Row gap={space.md} style={{ paddingVertical: space.sm }}>
          <Icon name="check-circle" size={24} color={c.good} />
          <AppText variant="row" style={{ flex: 1 }}>
            {t('Activo, tus pagos se detectan')}
          </AppText>
        </Row>
      ) : (
        <>
          <Center title={t('Falta un permiso')} body={t('Permite el acceso a notificaciones en Android')}>
            <Icon name="bell-off-outline" size={72} color={c.warn} />
          </Center>
          <Button label={t('Dar permiso')} icon="open-in-new" onPress={() => detections.openPermission()} />
          <RestrictedHelp />
        </>
      )}
      <ListGroup title={t('Apps que puede leer')}>
        {data.apps.map((a) => (
          <ToggleRow
            key={a.packageName}
            icon={a.label === 'Yape' ? 'cellphone-check' : 'bank-outline'}
            title={a.label}
            value={a.on}
            onChange={(on) => void run(() => detections.setApp(userId, a.packageName, on))}
          />
        ))}
      </ListGroup>
      <AppText variant="note" muted>
        {t('Plin llega desde la app de tu banco')}
      </AppText>
      <ListGroup>
        {data.pending.length > 0 && (
          <ListRow icon="trash-can-outline" title={t('Borrar pendientes')} value={String(data.pending.length)} onPress={() => setAsking('pendientes')} />
        )}
        <ListRow icon="power" title={t('Desactivar')} detail={t('Conserva tus pendientes')} arrow={false} onPress={() => void run(() => detections.disable(userId, false), t('Detección desactivada'))} />
        <ListRow icon="delete-forever-outline" iconColor={c.bad} title={t('Desactivar y borrar lo detectado')} onPress={() => setAsking('todo')} />
      </ListGroup>
      <Sheet visible={asking !== null} onClose={() => setAsking(null)} title={asking === 'todo' ? t('¿Desactivar y borrar todo?') : t('¿Borrar tus pendientes?')}>
        <AppText>{t('Los movimientos que ya confirmaste se quedan.')}</AppText>
        <Button
          label={asking === 'todo' ? t('Desactivar y borrar') : t('Borrar pendientes')}
          icon="trash-can-outline"
          kind="danger"
          onPress={() => {
            setAsking(null);
            if (asking === 'todo') void run(() => detections.disable(userId, true), t('Detección desactivada y datos borrados'));
            else void discard(data.pending);
          }}
        />
        <Button label={t('Cancelar')} kind="ghost" onPress={() => setAsking(null)} />
      </Sheet>
    </Screen>
  );
};
