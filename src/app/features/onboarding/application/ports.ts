import type { LocalDate } from '@/app/shared/domain/calendar';

export interface Reminder {
  /** `tipo-referencia`: dice qué es y a dónde lleva al tocarlo. */
  key: string;
  date: LocalDate;
  hour: number;
  title: string;
  body: string;
  /** Solo para la bandeja: los montos no salen en la pantalla de bloqueo. */
  amountCents?: number;
}

/** Botón "Hoy no gasté" del aviso diario. */
export const NO_SPEND_ACTION = 'sin_gasto';

/** Qué avisos quiere el usuario. Preferencia de este teléfono. */
export interface ReminderChoices {
  gastos: boolean;
  pagos: boolean;
  sueldo: boolean;
  resumen: boolean;
  /** Pagos detectados por confirmar. */
  detectados: boolean;
  /** Un mes sin crear un respaldo. */
  respaldo: boolean;
}

export interface Notifier {
  /** Permiso actual, sin preguntar. */
  granted(): Promise<boolean>;
  ensurePermission(): Promise<boolean>;
  /** Reemplaza todos los recordatorios programados por estos. */
  replaceAll(reminders: Reminder[]): Promise<void>;
  /** Un solo aviso que se actualiza con cuántos pagos detectados hay por confirmar. Con 0 se quita. */
  showDetected(count: number): Promise<void>;
  /** Escucha cuando se toca un recordatorio o uno de sus botones, también el que abrió la app. Devuelve cómo dejar de escuchar. */
  onOpen(listener: (key: string, action: string) => void): () => void;
}
