import 'expo-router/entry';
import { AppRegistry } from 'react-native';
import type { RawNotification } from '@/app/features/detections/domain/notification-reader';

// La arranca PaymentTaskService, también con la app cerrada. El contenedor se carga solo cuando hace falta.
AppRegistry.registerHeadlessTask('DetectarMovimiento', () => async (raw: RawNotification) => {
  const { detectMovement } = await import('@/app/main/detect-movement');
  await detectMovement(raw);
});
