import { useEffect } from 'react';
import { AppState, BackHandler, Modal, StyleSheet, View } from 'react-native';
import { LockScreen } from '@/app/features/dashboard/presentation/LockScreen';
import { usePrefs } from '@/app/shared/presentation/prefs';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { useAppStore } from './app-store';

/** Tiempo fuera de la app sin que se vuelva a pedir la huella: alcanza para ver un mensaje o tomar una foto. */
const GRACE_MS = 5 * 60 * 1000;

/** Tapa la app mientras falta la huella. La sesión sigue abierta: los pagos se siguen detectando. */
export const LockGate = () => {
  const c = useTheme();
  const userId = useAppStore((s) => s.user?.id);
  const locked = useAppStore((s) => s.locked);
  const introDone = useAppStore((s) => s.introDone);
  const enabled = usePrefs((p) => userId !== undefined && (p.bioLock[userId] ?? false));

  useEffect(() => {
    if (!enabled) return;
    let leftAt: number | null = null;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt = Date.now();
      if (state !== 'active' || leftAt === null) return;
      const away = Date.now() - leftAt;
      leftAt = null;
      // Negativo: atrasaron la hora del teléfono mientras tanto.
      if (away < 0 || away >= GRACE_MS) useAppStore.getState().setLocked(true);
    });
    return () => sub.remove();
  }, [enabled]);

  if (!locked) return null;
  return (
    <>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.scene }]} />
      {/* Un Modal, para quedar también encima de las hojas abiertas. Espera a la intro: la taparía. */}
      <Modal visible={introDone} animationType="none" onRequestClose={() => BackHandler.exitApp()} statusBarTranslucent navigationBarTranslucent>
        <LockScreen />
      </Modal>
    </>
  );
};
