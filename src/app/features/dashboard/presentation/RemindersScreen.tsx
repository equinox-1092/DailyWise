import { Linking } from 'react-native';
import { useAppStore } from '@/app/main/session/app-store';
import { useAsync, useContainer } from '@/app/main/session/container-context';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { Notice } from '@/app/shared/presentation/components/feedback';
import { Button, ListGroup, Screen } from '@/app/shared/presentation/components/primitives';
import { type Prefs, setPrefs, usePrefs } from '@/app/shared/presentation/prefs';

type Key = keyof Prefs['reminders'];
const ROWS: { key: Key; icon: string; title: string; detail: string }[] = [
  { key: 'gastos', icon: 'pencil-outline', title: msg('Registrar gastos'), detail: msg('Cada día a las 9:00 p. m.') },
  { key: 'pagos', icon: 'calendar-clock', title: msg('Pagos fijos'), detail: msg('Antes de cada vencimiento') },
  { key: 'sueldo', icon: 'cash-plus', title: msg('Día de cobro'), detail: msg('Para registrar tu sueldo') },
  { key: 'resumen', icon: 'chart-box-outline', title: msg('Resumen semanal'), detail: msg('Domingos a las 7:00 p. m.') },
  { key: 'detectados', icon: 'cellphone-check', title: msg('Movimientos detectados'), detail: msg('Un solo aviso, sin montos') },
  { key: 'respaldo', icon: 'cloud-alert-outline', title: msg('Respaldo'), detail: msg('Si pasas 30 días sin crear uno') },
];

/** Qué avisos enviar. Cada interruptor se aplica al tocarlo; al activar uno se pide el permiso del sistema. */
export const RemindersScreen = () => {
  const { detections, notifier } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const reminders = usePrefs((p) => p.reminders);
  const rows = ROWS.filter((r) => r.key !== 'detectados' || detections.available());
  // Se vuelve a leer al regresar de los ajustes del teléfono.
  const { data: granted } = useAsync(() => notifier.granted(), [notifier]);

  const toggle = async (key: Key, on: boolean) => {
    setPrefs({ reminders: { ...usePrefs.getState().reminders, [key]: on } });
    if (on) await notifier.ensurePermission().catch(() => false);
    invalidate(); // reprograma los recordatorios y vuelve a leer el permiso
  };

  return (
    <Screen header={<BackHeader title={t('Recordatorios')} />} edges={['top', 'bottom']}>
      {granted === false && rows.some((r) => reminders[r.key]) && (
        <>
          <Notice tone="warn" icon="bell-off-outline" text={t('Activa las notificaciones de DailyWise en tu teléfono para recibir estos avisos.')} />
          <Button label={t('Abrir ajustes del teléfono')} icon="open-in-new" kind="secondary" onPress={() => void Linking.openSettings()} />
        </>
      )}
      <ListGroup>
        {rows.map((r) => (
          <ToggleRow key={r.key} icon={r.icon} title={t(r.title)} detail={t(r.detail)} value={reminders[r.key]} onChange={(on) => void toggle(r.key, on)} />
        ))}
      </ListGroup>
    </Screen>
  );
};
