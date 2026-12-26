import type { Cents } from '@/app/shared/domain/money';
import type { SeenPayment } from './duplicates';
import type { DetectedPayment, PendingMovement } from './pending-movement';

export interface DetectionSettings {
  /** null: desactivada. Lo notificado antes de este momento no se guarda. */
  enabledAt: number | null;
  /** Nombres de paquete que el usuario permitió. */
  apps: string[];
}

export interface PendingSummary {
  count: number;
  totalCents: Cents;
}

/** Todo método recibe `userId`: un usuario nunca ve los pendientes de otro. */
export interface DetectionRepository {
  settings(userId: number): Promise<DetectionSettings>;
  saveSettings(userId: number, settings: DetectionSettings): Promise<void>;
  /** Los del mismo monto entre dos momentos, también los ya resueltos. */
  seenBetween(userId: number, amountCents: Cents, from: number, to: number): Promise<SeenPayment[]>;
  /** false si ya existía. */
  add(userId: number, payment: DetectedPayment, seen: SeenPayment, possibleDuplicate: boolean): Promise<boolean>;
  /** Del más reciente al más antiguo. */
  list(userId: number): Promise<PendingMovement[]>;
  find(userId: number, id: number): Promise<PendingMovement | null>;
  summary(userId: number): Promise<PendingSummary>;
  /** Deja de ser pendiente y pierde sus textos; queda la huella para no detectarlo otra vez. */
  resolve(userId: number, ids: readonly number[], status: 'CONFIRMADO' | 'DESCARTADO', at: number): Promise<void>;
  /** Deshace `resolve`. Los textos vienen de quien los tenía en pantalla. */
  reopen(userId: number, pending: readonly PendingMovement[]): Promise<void>;
  purgeResolvedBefore(timestamp: number): Promise<void>;
  clear(userId: number): Promise<void>;
}
