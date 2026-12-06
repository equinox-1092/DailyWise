import { create } from 'zustand';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import type { User } from '@/app/features/auth/domain/user';

interface Toast {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface AppState {
  user: User | null;
  profile: FinancialProfile | null;
  tutorialSeen: boolean;
  /** La intro de marca terminó (o no se reprodujo): las pantallas pueden empezar su entrada. */
  introDone: boolean;
  /** Sube tras cada escritura: las pantallas que lo leen recargan sus datos. */
  dataVersion: number;
  toast: Toast | null;
  /** Último usuario/perfil no nulos: evitan fallos en el último render tras cerrar sesión. */
  lastUserId: number;
  lastProfile: FinancialProfile | null;
  setSession: (s: { user: User | null; profile: FinancialProfile | null; tutorialSeen: boolean }) => void;
  setProfile: (profile: FinancialProfile) => void;
  setTutorialSeen: (seen: boolean) => void;
  setIntroDone: () => void;
  invalidate: () => void;
  showToast: (t: Omit<Toast, 'id'>) => void;
  hideToast: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  profile: null,
  tutorialSeen: false,
  introDone: false,
  dataVersion: 0,
  toast: null,
  lastUserId: 0,
  lastProfile: null,
  setSession: (s) =>
    set((st) => ({
      ...s,
      lastUserId: s.user?.id ?? st.lastUserId,
      lastProfile: s.profile ?? st.lastProfile,
    })),
  setProfile: (profile) => set((st) => ({ profile, lastProfile: profile, dataVersion: st.dataVersion + 1 })),
  setTutorialSeen: (tutorialSeen) => set({ tutorialSeen }),
  setIntroDone: () => set({ introDone: true }),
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
