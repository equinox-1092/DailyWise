import * as SecureStore from 'expo-secure-store';
import type { SessionStore } from '@/app/features/auth/application/ports';

const KEY = 'dailywise.session';

/** Sesión en el almacenamiento cifrado del sistema (Android Keystore). */
export const secureSessionStore: SessionStore = {
  async load() {
    const raw = await SecureStore.getItemAsync(KEY);
    const userId = raw ? Number(raw) : NaN;
    return Number.isInteger(userId) && userId > 0 ? userId : null;
  },
  save: (userId) => SecureStore.setItemAsync(KEY, String(userId)),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
