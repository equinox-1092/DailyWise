import type { LocalDate } from '@/app/shared/domain/calendar';

export interface Reminder {
  key: string;
  date: LocalDate;
  hour: number;
  title: string;
  body: string;
}

export interface Notifier {
  ensurePermission(): Promise<boolean>;
  /** Reemplaza todos los recordatorios programados por estos. */
  replaceAll(reminders: Reminder[]): Promise<void>;
}
