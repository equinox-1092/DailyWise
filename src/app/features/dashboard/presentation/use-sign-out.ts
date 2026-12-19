import { useAppStore } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';

/** Deja el teléfono sin sesión ni avisos de esta cuenta. `end` cierra la sesión o borra la cuenta. */
export const useSignOut = () => {
  const { notifier } = useContainer();
  const setSession = useAppStore((s) => s.setSession);
  return {
    end: async (end: () => Promise<unknown>) => {
      await end();
      await notifier.replaceAll([]).catch(() => undefined);
    },
    leave: () => setSession({ user: null, profile: null, tutorialSeen: false }),
  };
};
