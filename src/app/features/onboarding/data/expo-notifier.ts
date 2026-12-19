import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { t } from '@/app/shared/i18n';
import type { Notifier, Reminder } from '@/app/features/onboarding/application/ports';

const CHANNEL_ID = 'recordatorios';
const LIMA_UTC_OFFSET_HOURS = 5;

/** Fecha 'YYYY-MM-DD' + hora de Lima → instante absoluto. */
const limaInstant = (date: string, hour: number): Date => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hour + LIMA_UTC_OFFSET_HOURS));
};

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

export const expoNotifier: Notifier = {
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
    await Notifications.cancelAllScheduledNotificationsAsync();
    const now = Date.now();
    for (const r of reminders) {
      const when = limaInstant(r.date, r.hour);
      if (when.getTime() <= now) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: r.key,
        content: { title: r.title, body: r.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL_ID },
      });
    }
  },
};
