import { router } from 'expo-router';
import { useEffect, useEffectEvent, useMemo } from 'react';
import { AppState } from 'react-native';
import { useNoSpend } from '@/app/features/dashboard/presentation/use-no-spend';
import { NO_SPEND_ACTION } from '@/app/features/onboarding/application/ports';
import { addDays } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { daysText } from '@/app/shared/presentation/format/format';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { useAppStore, useUserId } from './app-store';
import { background } from './background';
import { useContainer } from './container-context';

const NONE: string[] = [];

/** Avisos vigentes y cuáles no se han leído. Lo leído se recuerda en este teléfono. */
export const useNotices = () => {
  const userId = useUserId();
  const notices = useAppStore((s) => s.notices);
  const read = usePrefs((p) => p.readNotices[userId] ?? NONE);
  const unread = useMemo(() => new Set(notices?.filter((n) => !read.includes(n.key)).map((n) => n.key)), [notices, read]);
  /** Solo se conservan las claves que siguen en la bandeja: la lista no crece. */
  const markRead = (keys: string[]) => {
    const kept = (notices ?? []).map((n) => n.key).filter((k) => keys.includes(k) || !unread.has(k));
    setPrefs({ readNotices: { ...usePrefs.getState().readNotices, [userId]: kept } });
  };
  return { notices, unread, markRead };
};

/** Va a una pestaña cerrando lo que haya encima: no se apila otro juego de pestañas. */
const goToTab = (href: Parameters<typeof router.navigate>[0]) => {
  if (router.canDismiss()) router.dismissAll();
  router.navigate(href);
};

/** Lleva a donde se resuelve el aviso. La clave es `tipo-referencia`, igual en la bandeja y en el sistema. */
export const openNotice = (key: string) => {
  const [kind, ref] = key.split('-');
  if (kind === 'gastos') router.navigate('/registrar');
  else if (kind === 'respaldo') router.navigate('/respaldo');
  else if (kind === 'tarjeta') router.navigate('/tarjetas');
  else if (kind === 'deuda') router.navigate('/deudas');
  else if (kind === 'resumen') goToTab('/resumen');
  else if (kind === 'detectado') router.navigate({ pathname: '/completar', params: { id: ref } });
  else if (kind === 'detectados') goToTab({ pathname: '/movimientos', params: { pendientes: String(Date.now()) } });
  else if (kind === 'pago') goToTab({ pathname: '/', params: { pagar: ref } });
  else goToTab('/');
};

/** Lo que pasa fuera de las pantallas: avisos tocados en el sistema, la bandeja y la racha que sube. No dibuja nada. */
export const SessionEffects = () => {
  const { budget, detections, inbox, notifier } = useContainer();
  const userId = useAppStore((s) => s.user?.id);
  const profile = useAppStore((s) => s.profile);
  const introDone = useAppStore((s) => s.introDone && !s.entering);
  const dataVersion = useAppStore((s) => s.dataVersion);
  const streak = useAppStore((s) => s.streak?.current);
  const lang = usePrefs((p) => p.lang);
  const reminders = usePrefs((p) => p.reminders);
  const lastBackup = usePrefs((p) => (userId ? p.lastBackup[userId] : undefined));
  const confirmNoSpend = useNoSpend();
  const ready = userId !== undefined && profile !== null && introDone;

  useEffect(() => {
    if (!userId || !profile) return;
    let alive = true;
    const cancel = background('avisos', () =>
      inbox.list(userId, profile, lastBackup).then(
        (notices) => alive && useAppStore.setState({ notices, noticesFailed: false }),
        () => alive && useAppStore.setState({ noticesFailed: true }),
      ),
    );
    return () => {
      alive = false;
      cancel();
    };
  }, [inbox, userId, profile, lastBackup, dataVersion, lang, reminders]);

  // Al abrir y al cerrar la sesión: el teléfono solo lee lo que permitió quien la tiene abierta.
  useEffect(() => void detections.sync(userId ?? null).catch(() => undefined), [detections, userId]);

  // Al volver a la app se recupera lo que no se pudo guardar en segundo plano. El aviso del sistema ya cumplió.
  useEffect(() => {
    if (!userId) return;
    const catchUp = async () => {
      void notifier.showDetected(0).catch(() => undefined);
      if ((await detections.catchUp(userId)) > 0) useAppStore.getState().invalidate();
    };
    void catchUp().catch(() => undefined);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && void catchUp().catch(() => undefined));
    return () => sub.remove();
  }, [detections, notifier, userId]);

  const onOpen = useEffectEvent((key: string, action: string) => {
    if (action !== NO_SPEND_ACTION) return openNotice(key);
    goToTab('/');
    // El aviso pudo quedar de otro día: vale para el suyo, y solo si es hoy o ayer.
    const today = budget.today();
    const yesterday = addDays(today, -1);
    if (key === `gastos-${today}`) void confirmNoSpend();
    else if (key === `gastos-${yesterday}`) void confirmNoSpend(yesterday);
  });
  // Al abrir la app desde un aviso se espera a la sesión y a la intro; antes, los guardias descartarían la ruta.
  useEffect(() => (ready ? notifier.onOpen((key, action) => onOpen(key, action)) : undefined), [ready, notifier]);

  // La racha sube cuando el día termina: se celebra una vez, al abrir la app después.
  useEffect(() => {
    if (!ready || userId === undefined || streak === undefined) return;
    const all = usePrefs.getState().streakSeen;
    const seen = all[userId];
    if (seen === streak) return;
    if (seen !== undefined && streak > Math.max(1, seen)) {
      useAppStore.getState().showToast({ message: t('{days} seguidos', { days: daysText(streak) }), detail: t('Tu racha sigue activa'), tone: 'accent' });
    }
    setPrefs({ streakSeen: { ...all, [userId]: streak } });
  }, [ready, streak, userId]);

  return null;
};
