import * as SecureStore from 'expo-secure-store';
import type { AttemptStore } from '@/app/features/auth/application/ports';

/** El nombre ya está validado (letras, números, . - _): sirve como clave de SecureStore. */
const key = (name: string) => `dailywise.attempts.${name}`;

/** Se guarda en disco: cerrar la app a la fuerza no reinicia la cuenta de intentos. */
export const secureAttemptStore: AttemptStore = {
  async load(name) {
    const fails = Number(await SecureStore.getItemAsync(key(name)));
    return Number.isInteger(fails) && fails > 0 ? fails : 0;
  },
  save: (name, fails) => SecureStore.setItemAsync(key(name), String(fails)),
  clear: (name) => SecureStore.deleteItemAsync(key(name)),
};
