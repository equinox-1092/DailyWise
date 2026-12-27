import { create } from 'zustand';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import type { Notice } from '@/app/features/onboarding/application/inbox';
import type { StreakSummary } from '@/app/features/streaks/application/streaks';
import type { User } from '@/app/features/auth/domain/user';

/** El tono decide el icono y el color. */
export type ToastTone = 'good' | 'primary' | 'accent' | 'warn' | 'bad' | 'neutral';

export interface Toast {
  id: number;
  message: string;
  detail?: string;
  /** 'good' si no se indica. */
  tone?: ToastTone;
  actionLabel?: string;
  /** Si falla, la tarjeta muestra el motivo: quien la crea no tiene que hacerlo. */
  onAction?: () => Promise<unknown>;
}

interface AppState {
  user: User | null;
  profile: FinancialProfile | null;
  /** Llegó con un respaldo: después de crear la cuenta se le pide el archivo. */
  restoring: boolean;
  /** La intro de marca terminó (o no se reprodujo): las pantallas pueden empezar su entrada. */
  introDone: boolean;
  /** Acaba de ingresar o de crear su cuenta: se reproduce la bienvenida sobre la siguiente pantalla. */
  entering: boolean;
  /** Hay sesión, pero falta la huella o la contraseña para verla. */
  locked: boolean;
  /** Sube tras cada escritura: las pantallas que lo leen recargan sus datos. */
  dataVersion: number;
  toast: Toast | null;
  /** Racha al día: la carga la raíz una vez y la usan la cabecera, Inicio y Rachas. */
  streak: StreakSummary | null;
  streakFailed: boolean;
  /** Bandeja de avisos. null: aún no se calcula. */
  notices: Notice[] | null;
  noticesFailed: boolean;
  /** Último usuario/perfil no nulos: evitan fallos en el último render tras cerrar sesión. */
  lastUserId: number;
  lastProfile: FinancialProfile | null;
  setSession: (s: { user: User | null; profile: FinancialProfile | null }, entering?: boolean) => void;
  setEntered: () => void;
  setProfile: (profile: FinancialProfile) => void;
  setRestoring: (restoring: boolean) => void;
  setIntroDone: (done: boolean) => void;
  setLocked: (locked: boolean) => void;
  setStreak: (streak: StreakSummary | null) => void;
  invalidate: () => void;
  showToast: (t: Omit<Toast, 'id'>) => void;
  hideToast: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  profile: null,
  restoring: false,
  introDone: false,
  entering: false,
  locked: false,
  dataVersion: 0,
  toast: null,
  streak: null,
  streakFailed: false,
  notices: null,
  noticesFailed: false,
  lastUserId: 0,
  lastProfile: null,
  setSession: (s, entering = false) =>
    set((st) => ({
      ...s,
      entering,
      // Al salir se olvida; al entrar decide a dónde se va.
      restoring: s.user !== null && st.restoring,
      locked: false,
      // Un aviso de la sesión anterior (y su "Deshacer") no pasa a la siguiente.
      toast: null,
      streak: null,
      streakFailed: false,
      notices: null,
      noticesFailed: false,
      lastUserId: s.user?.id ?? st.lastUserId,
      lastProfile: s.profile ?? st.lastProfile,
    })),
  setProfile: (profile) => set((st) => ({ profile, lastProfile: profile, dataVersion: st.dataVersion + 1 })),
  setRestoring: (restoring) => set({ restoring }),
  /** null: no se pudo calcular. Se conserva la anterior para no parpadear. */
  setStreak: (streak) => set((st) => ({ streak: streak ?? st.streak, streakFailed: streak === null })),
  setEntered: () => set({ entering: false }),
  setIntroDone: (introDone) => set({ introDone }),
  setLocked: (locked) => set({ locked }),
  invalidate: () => set((st) => ({ dataVersion: st.dataVersion + 1 })),
  showToast: (t) => set({ toast: { ...t, id: Date.now() } }),
  hideToast: () => set({ toast: null }),
}));

/**
 * Usuario y perfil de la sesión para pantallas protegidas. Al cerrar sesión, una pantalla puede
 * renderizarse una vez más antes de desmontarse: se usa el último valor en vez de fallar.
 */
export const useUserId = (): number => useAppStore((s) => s.user?.id ?? s.lastUserId);

export const useProfile = (): FinancialProfile => {
  const profile = useAppStore((s) => s.profile ?? s.lastProfile);
  if (!profile) throw new Error('Pantalla protegida sin perfil');
  return profile;
};
