import { AppState } from 'react-native';
import type { RawNotification } from '@/app/features/detections/domain/notification-reader';
import { usePrefs } from '@/app/shared/presentation/prefs';
import { getContainer } from './container';
import { useAppStore } from './session/app-store';

/** Tarea de segundo plano: guarda el pago y avisa. Un fallo no se registra, porque el error podría llevar texto del aviso. */
export const detectMovement = async (raw: RawNotification): Promise<void> => {
  try {
    const { currentUser, detections, notifier } = await getContainer();
    if (!(await detections.process(raw))) return;
    useAppStore.getState().invalidate();
    const userId = await currentUser();
    if (userId === null || AppState.currentState === 'active' || !usePrefs.getState().reminders.detectados) return;
    await notifier.showDetected((await detections.summary(userId)).count);
  } catch {
    // Al abrir la app se relee lo que siga en la barra de notificaciones.
  }
};
