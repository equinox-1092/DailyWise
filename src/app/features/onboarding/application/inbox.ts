import type { Clock } from '@/app/shared/application/ports';
import { addDays, diffDays, limaInstant, limaToday, type LocalDate, maxDate } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import type { Reminder } from './ports';

export interface InboxDeps {
  clock: Clock;
  remindersFrom: (userId: number, from: LocalDate) => Promise<Reminder[]>;
  pendingSalary: (userId: number, profile: FinancialProfile) => Promise<{ date: LocalDate } | null>;
  /** Pagos detectados por confirmar. */
  detected: (userId: number) => Promise<{ id: number; at: number; date: LocalDate; amountCents: number }[]>;
}

export interface Notice extends Reminder {
  /** Momento en que se avisó (ms). */
  at: number;
}

const INBOX_DAYS = 7;
const BACKUP_DAYS = 7;
const BACKUP_HOUR = 9;

/**
 * Bandeja de avisos. No guarda nada: son los recordatorios de la última semana que ya sonaron y siguen
 * vigentes. Al pagar, cobrar o registrar, el aviso desaparece solo.
 */
export const makeInbox = ({ clock, remindersFrom, pendingSalary, detected }: InboxDeps) => ({
  async list(userId: number, profile: FinancialProfile, lastBackup?: number): Promise<Notice[]> {
    const today = limaToday(clock.now());
    const [reminders, salary, pending] = await Promise.all([
      remindersFrom(userId, maxDate(addDays(today, -INBOX_DAYS), profile.openingDate)),
      pendingSalary(userId, profile),
      detected(userId),
    ]);
    const applies = (r: Reminder) => {
      if (r.key.startsWith('gastos')) return r.date === today;
      if (r.key.startsWith('sueldo')) return r.date === salary?.date;
      return true;
    };
    const all = reminders.filter(applies);
    // Sin ninguno, se cuenta desde que empezó a usar la app.
    const day = lastBackup ? limaToday(lastBackup) : profile.openingDate;
    all.push({
      key: `respaldo-${lastBackup ?? 0}`,
      date: addDays(day, BACKUP_DAYS),
      hour: BACKUP_HOUR,
      title: t('{n} días sin respaldo', { n: diffDays(day, today) }),
      body: t('Crea uno para no perder tus datos.'),
    });
    const found = pending
      .filter((p) => p.date >= addDays(today, -INBOX_DAYS))
      .map((p): Notice => ({
        key: `detectado-${p.id}`,
        date: p.date,
        hour: 0,
        title: t('Detectamos un movimiento'),
        body: t('Completa los datos.'),
        amountCents: p.amountCents,
        at: p.at,
      }));
    return [...all.map((r): Notice => ({ ...r, at: limaInstant(r.date, r.hour) })), ...found]
      .filter((n) => n.at <= clock.now())
      .sort((a, b) => b.at - a.at);
  },
});
