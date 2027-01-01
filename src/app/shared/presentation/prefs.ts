import Storage from 'expo-sqlite/kv-store';
import { Appearance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { create } from 'zustand';
import { type Lang, setLang } from '@/app/shared/i18n';

/**
 * Preferencias de este teléfono, no de la cuenta: se aplican antes de iniciar sesión y no van en el respaldo.
 * Se leen en síncrono al cargar el módulo, así la primera pantalla ya sale con el tema y el idioma correctos.
 */
export interface Prefs {
  theme: 'claro' | 'oscuro' | 'sistema';
  lang: Lang;
  reduceMotion: boolean;
  textSize: 'normal' | 'grande';
  reminders: { gastos: boolean; pagos: boolean; sueldo: boolean; resumen: boolean; detectados: boolean; respaldo: boolean };
  /** Ya hubo una cuenta en este teléfono: al salir se va a ingresar y no a la presentación. */
  hasAccount: boolean;
  /** Último respaldo creado por usuario (ms). */
  lastBackup: Record<number, number>;
  /** Ya se ofreció activar las notificaciones en Avisos. */
  askedNotices: boolean;
  /** Avisos leídos por usuario. */
  readNotices: Record<number, string[]>;
  /** Última racha mostrada por usuario: se celebra solo cuando sube. */
  streakSeen: Record<number, number>;
  /** Mes de la última medalla que se vio abrirse, por usuario. */
  medalSeen: Record<number, string>;
  /** Pide la huella para entrar, por usuario. */
  bioLock: Record<number, boolean>;
  /** Foto de perfil por usuario: nombre del archivo. */
  photo: Record<number, string>;
  /** Meta que eligió ver arriba en Metas, por usuario. */
  mainGoal: Record<number, number>;
  /** Inicio muestra puntos en lugar de los montos. */
  hideAmounts: boolean;
}

const KEY = 'dailywise.prefs';
const DEFAULTS: Prefs = {
  theme: 'sistema',
  lang: 'es',
  reduceMotion: false,
  textSize: 'normal',
  reminders: { gastos: false, pagos: true, sueldo: true, resumen: false, detectados: true, respaldo: true },
  hasAccount: false,
  lastBackup: {},
  askedNotices: false,
  readNotices: {},
  streakSeen: {},
  medalSeen: {},
  bioLock: {},
  photo: {},
  mainGoal: {},
  hideAmounts: false,
};

const read = (): Prefs => {
  try {
    const saved = JSON.parse(Storage.getItemSync(KEY) ?? '{}') as Partial<Prefs>;
    // Los recordatorios se mezclan uno por uno: los guardados por una versión anterior no tienen los nuevos.
    return { ...DEFAULTS, ...saved, reminders: { ...DEFAULTS.reminders, ...saved.reminders } };
  } catch {
    return DEFAULTS; // archivo dañado: mejor los valores por defecto que no abrir la app
  }
};

const apply = (p: Prefs) => {
  Appearance.setColorScheme(p.theme === 'sistema' ? 'auto' : p.theme === 'oscuro' ? 'dark' : 'light');
  setLang(p.lang);
};

const initial = read();
apply(initial);

export const usePrefs = create<Prefs>(() => initial);

export const setPrefs = (patch: Partial<Prefs>) => {
  const next = { ...usePrefs.getState(), ...patch };
  Storage.setItemSync(KEY, JSON.stringify(next));
  apply(next);
  usePrefs.setState(next);
};

/** Olvida lo de una cuenta borrada. SQLite puede dar su número a la siguiente, que heredaría sus avisos leídos y su racha. */
export const forgetUser = (userId: number) => {
  const without = <T,>({ [userId]: _removed, ...rest }: Record<number, T>): Record<number, T> => rest;
  const { lastBackup, readNotices, streakSeen, medalSeen, bioLock, photo, mainGoal } = usePrefs.getState();
  setPrefs({ lastBackup: without(lastBackup), readNotices: without(readNotices), streakSeen: without(streakSeen), medalSeen: without(medalSeen), bioLock: without(bioLock), photo: without(photo), mainGoal: without(mainGoal), hasAccount: false });
};

/** El ajuste de la app o el del sistema. El hook de Reanimated solo conoce el del sistema. */
export const useReduceMotion = (): boolean => {
  const system = useReducedMotion();
  return usePrefs((p) => p.reduceMotion) || system;
};

const LARGE_TEXT = 1.18;
export const useTextScale = (): number => usePrefs((p) => (p.textSize === 'grande' ? LARGE_TEXT : 1));
