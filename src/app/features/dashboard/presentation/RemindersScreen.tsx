import { useState } from 'react';
import { Linking } from 'react-native';
import { useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { ErrorText, Notice } from '@/app/shared/presentation/components/feedback';
import { Button, ListGroup, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { describeError } from '@/app/shared/presentation/format/error-messages';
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

/** Qué avisos enviar. El permiso del sistema se pide al guardar, y solo si hay algo activado. */
export const RemindersScreen = () => {
  const userId = useUserId();
  const { detections, notifier, onboarding } = useContainer();
  const rows = ROWS.filter((r) => r.key !== 'detectados' || detections.available());
  const saved = usePrefs((p) => p.reminders);
  const [draft, setDraft] = useState(saved);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = ROWS.some(({ key }) => draft[key] !== saved[key]);

  const save = async () => {
    setError(null);
    setPrefs({ reminders: draft });
    const wanted = rows.some((r) => draft[r.key]);
    setBlocked(wanted && !(await notifier.ensurePermission()));
    await onboarding.refreshReminders(userId);
  };

  return (
    <Screen
      header={<BackHeader title={t('Recordatorios')} />}
      edges={['top', 'bottom']}
      footer={
        <>
          <ErrorText text={error} />
          <SaveButton
            label={changed ? t('Guardar cambios') : t('Sin cambios')}
            savedLabel={t('Cambios guardados')}
            icon="check"
            disabled={!changed}
            save={save}
            onError={(e) => setError(describeError(e))}
          />
        </>
      }
    >
      <ListGroup>
        {rows.map((r) => (
          <ToggleRow key={r.key} icon={r.icon} title={t(r.title)} detail={t(r.detail)} value={draft[r.key]} onChange={(v) => setDraft({ ...draft, [r.key]: v })} />
        ))}
      </ListGroup>
      {blocked && (
        <>
          <Notice tone="warn" icon="bell-off-outline" text={t('Tu teléfono tiene bloqueadas las notificaciones de DailyWise. Actívalas para recibir avisos.')} />
          <Button label={t('Abrir ajustes del teléfono')} icon="open-in-new" kind="secondary" onPress={() => void Linking.openSettings()} />
        </>
      )}
    </Screen>
  );
};
