import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { Accordion, ToggleRow } from '@/app/shared/presentation/components/controls';
import { EmptyState, LoadError, Notice, Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Card, Icon, ListGroup, ListRow, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { Skeleton } from '@/app/shared/presentation/components/skeleton';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { useGoBack } from '@/app/shared/presentation/use-go-back';
import { usePendingActions } from './use-pending-actions';

const DISCLOSURE: { icon: string; title: string; detail: string }[] = [
  { icon: 'eye-outline', title: msg('Qué leemos'), detail: msg('Solo las notificaciones de las apps de pago que elijas, también con DailyWise cerrada.') },
  { icon: 'content-save-outline', title: msg('Qué guardamos'), detail: msg('Monto, fecha, app de origen y, si aparece, el nombre y el motivo.') },
  { icon: 'eye-off-outline', title: msg('Qué no guardamos'), detail: msg('El resto del texto. Se descarta al momento.') },
  { icon: 'cellphone-lock', title: msg('Dónde queda'), detail: msg('En este teléfono. No enviamos nada.') },
  { icon: 'hand-back-right-outline', title: msg('Tú decides'), detail: msg('Nada cuenta en tu presupuesto hasta que lo confirmes. Puedes desactivarlo cuando quieras.') },
];

/** Android bloquea este permiso en las apps que no vienen de una tienda. */
const RestrictedHelp = () => (
  <ListGroup>
    <Accordion title={t('¿Android no te deja activarlo?')}>
      <AppText muted>{t('Abre la información de la app, toca el menú ⋮ de arriba y elige "Permitir ajustes restringidos". Luego vuelve a intentarlo.')}</AppText>
      <Button label={t('Abrir información de la app')} icon="open-in-new" kind="secondary" onPress={() => void Linking.openSettings()} />
    </Accordion>
  </ListGroup>
);

/** Aviso previo, estado del permiso, apps permitidas y borrado. */
export const DetectionSettingsScreen = () => {
  const goBack = useGoBack();
  const c = useTheme();
  const userId = useUserId();
  const { detections } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const showToast = useAppStore((s) => s.showToast);
  const { discard } = usePendingActions();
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

  const header = <BackHeader title={t('Movimientos detectados')} />;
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
            <Button
              label={t('Activar')}
              onPress={() =>
                void run(async () => {
                  await detections.enable(userId);
                  if (!data.granted) detections.openPermission();
                })
              }
            />
            <Button label={t('Ahora no')} kind="ghost" onPress={goBack} />
          </>
        }
      >
        <View style={{ gap: space.xs }}>
          <AppText variant="headline" accessibilityRole="header">
            {t('Registra tus pagos sin escribirlos')}
          </AppText>
          <AppText muted>{t('DailyWise lee los avisos de Yape, Plin y tu banco, y te deja el movimiento listo para completar.')}</AppText>
        </View>
        <Card style={{ gap: space.lg }}>
          {DISCLOSURE.map((d) => (
            <Row key={d.title} gap={space.md} style={{ alignItems: 'flex-start' }}>
              <Icon name={d.icon} size={22} color={c.primary} />
              <View style={{ flex: 1 }}>
                <AppText variant="heading">{t(d.title)}</AppText>
                <AppText muted>{t(d.detail)}</AppText>
              </View>
            </Row>
          ))}
        </Card>
        <AppText variant="caption" muted>
          {t('Al activar, Android te pedirá permitir el acceso a notificaciones.')}
        </AppText>
      </Screen>
    );
  }

  return (
    <Screen header={header} edges={['top', 'bottom']}>
      {data.granted ? (
        <Notice tone="good" icon="check-circle-outline" text={t('Activo. Lo que detectemos aparecerá en Movimientos, en Pendientes.')} />
      ) : (
        <>
          <Notice tone="warn" icon="alert-outline" text={t('Inactivo. Falta permitir el acceso a notificaciones en Android.')} />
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
      <AppText variant="caption" muted>
        {t('Plin llega desde la app de tu banco.')}
      </AppText>
      <ListGroup title={t('Datos')}>
        {data.pending.length > 0 && (
          <ListRow icon="trash-can-outline" iconColor={c.bad} title={t('Borrar pendientes')} value={String(data.pending.length)} onPress={() => setAsking('pendientes')} />
        )}
        <ListRow icon="power" title={t('Desactivar')} detail={t('Conserva tus pendientes')} onPress={() => void run(() => detections.disable(userId, false), t('Detección desactivada'))} />
        <ListRow icon="delete-forever-outline" iconColor={c.bad} title={t('Desactivar y borrar todo lo detectado')} onPress={() => setAsking('todo')} />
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
