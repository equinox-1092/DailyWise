import type { LocalDate } from '@/app/shared/domain/calendar';

export interface Reminder {
  key: string;
  date: LocalDate;
  hour: number;
  title: string;
  body: string;
}

/** Qué avisos quiere el usuario. Preferencia de este teléfono. */
export interface ReminderChoices {
  gastos: boolean;
  pagos: boolean;
  sueldo: boolean;
  resumen: boolean;
}

export interface Notifier {
  ensurePermission(): Promise<boolean>;
  /** Reemplaza todos los recordatorios programados por estos. */
  replaceAll(reminders: Reminder[]): Promise<void>;
}
