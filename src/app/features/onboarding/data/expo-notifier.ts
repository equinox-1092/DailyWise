import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { limaInstant } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { NO_SPEND_ACTION, type Notifier, type Reminder } from '@/app/features/onboarding/application/ports';

const CHANNEL_ID = 'recordatorios';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Idempotente. En Android < 13 no se pide permiso, así que el canal se crea aquí también. */
const ensureChannel = async () => {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: t('Recordatorios'),
    // eslint-disable-next-line import/namespace -- enum reexportado desde los tipos; existe en tiempo de ejecución.
    importance: Notifications.AndroidImportance.DEFAULT,
  });
};

/**
 * Botones de cada tipo de aviso. Todos abren la app: cerrada, no hay código que pueda registrar nada.
 * Se registran en cada programación para que sigan el idioma.
 */
const registerActions = async () => {
  const actions: Record<string, [id: string, label: string][]> = {
    gastos: [['abrir', t('Registrar')], [NO_SPEND_ACTION, t('Hoy no gasté')]],
    pago: [['abrir', t('Pagar')]],
    sueldo: [['abrir', t('Registrar sueldo')]],
  };
  for (const [kind, buttons] of Object.entries(actions)) {
    await Notifications.setNotificationCategoryAsync(
      kind,
      buttons.map(([identifier, buttonTitle]) => ({ identifier, buttonTitle, options: { opensAppToForeground: true } })),
    );
  }
};

export const expoNotifier: Notifier = {
  granted: async () => (await Notifications.getPermissionsAsync()).granted,

  async ensurePermission() {
    await ensureChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  },

  async replaceAll(reminders: Reminder[]) {
    const current = await Notifications.getPermissionsAsync();
    if (!current.granted) return;
    await ensureChannel();
    await registerActions();
    await Notifications.cancelAllScheduledNotificationsAsync();
    const now = Date.now();
    for (const r of reminders) {
      const when = limaInstant(r.date, r.hour);
      if (when <= now) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: r.key,
        content: { title: r.title, body: r.body, categoryIdentifier: r.key.split('-')[0] },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(when), channelId: CHANNEL_ID },
      });
    }
  },

  onOpen(listener) {
    // La respuesta se lee y se borra: ni el arranque ni el evento la entregan dos veces.
    const take = () => {
      const response = Notifications.getLastNotificationResponse();
      if (!response) return;
      Notifications.clearLastNotificationResponse();
      const key = response.notification.request.identifier;
      // Al tocar un botón, Android deja el aviso en la bandeja del sistema.
      void Notifications.dismissNotificationAsync(key).catch(() => undefined);
      listener(key, response.actionIdentifier);
    };
    take();
    const sub = Notifications.addNotificationResponseReceivedListener(take);
    return () => sub.remove();
  },
};
