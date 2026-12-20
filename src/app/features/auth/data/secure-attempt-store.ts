import * as SecureStore from 'expo-secure-store';
import type { AttemptStore } from '@/app/features/auth/application/ports';

/** El nombre ya está validado (letras, números, . - _): sirve como clave de SecureStore. */
const key = (username: string) => `dailywise.attempts.${username}`;

/** Se guarda en disco: cerrar la app a la fuerza no reinicia la cuenta de intentos. */
export const secureAttemptStore: AttemptStore = {
  async load(username) {
    const [fails, at] = ((await SecureStore.getItemAsync(key(username))) ?? '').split('|').map(Number);
    return Number.isInteger(fails) && Number.isInteger(at) ? { fails, at } : null;
  },
  save: (username, { fails, at }) => SecureStore.setItemAsync(key(username), `${fails}|${at}`),
  clear: (username) => SecureStore.deleteItemAsync(key(username)),
};
