import type { LocalDate } from '@/app/shared/domain/calendar';

/** Widget de la pantalla de inicio del teléfono. */
export interface DailyWidget {
  /** Un texto ya listo por día: el teléfono elige el de hoy sin abrir la app. */
  show(days: { date: LocalDate; label: string; amount: string }[], addLabel: string): void;
  /** Sin sesión: no queda ningún monto a la vista. */
  clear(): void;
}
