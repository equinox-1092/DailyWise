import type { SetupDraft, SetupStep } from './setup-draft';

/** Progreso de la configuración guardado para retomarla, y ayudas ya vistas. */
export interface SetupRepository {
  getDraft(userId: number): Promise<{ step: SetupStep; draft: SetupDraft } | null>;
  saveDraft(userId: number, step: SetupStep, draft: SetupDraft): Promise<void>;
  clearDraft(userId: number): Promise<void>;
  helpSeen(userId: number): Promise<Set<string>>;
  markHelpSeen(userId: number, key: string): Promise<void>;
}
