/** App completa para pruebas: casos de uso + repositorios SQL reales + migraciones, con reloj controlado. */
import { createHash } from 'node:crypto';
import { sqliteDetectionRepository } from '@/app/features/detections/data/sqlite-detection-repository';
import type { RawNotification } from '@/app/features/detections/domain/notification-reader';
import { sqliteAccountRepository } from '@/app/features/accounts/data/sqlite-account-repository';
import { sqliteUserRepository } from '@/app/features/auth/data/sqlite-user-repository';
import { sqliteLedgerRepository, sqliteSavingsRepository } from '@/app/features/budget/data/sqlite-budget-repositories';
import { sqliteProfileRepository } from '@/app/features/budget/data/sqlite-profile-repository';
import { sqliteCategoryRepository } from '@/app/features/categories/data/sqlite-category-repository';
import { sqliteCardRepository } from '@/app/features/cards/data/sqlite-card-repository';
import { sqliteDebtRepository } from '@/app/features/debts/data/sqlite-debt-repository';
import { sqliteFixedPaymentRepository } from '@/app/features/fixed-payments/data/sqlite-fixed-payment-repository';
import type { SavingsPlan } from '@/app/features/budget/domain/financial-profile';
import type { MovementDraft } from '@/app/features/movements/domain/movement';
import { sqliteMovementRepository } from '@/app/features/movements/data/sqlite-movement-repository';
import type { Reminder, ReminderChoices } from '@/app/features/onboarding/application/ports';
import { sqliteSetupRepository } from '@/app/features/onboarding/data/sqlite-setup-repository';
import type { SetupDraft } from '@/app/features/onboarding/domain/setup-draft';
import type { PhotoText } from '@/app/features/scan/domain/text-reader';
import { sqliteGoalRepository } from '@/app/features/goals/data/sqlite-goal-repository';
import { sqliteBackupRepository } from '@/app/features/backup/data/sqlite-backup-repository';
import { sqliteStreakRepository } from '@/app/features/streaks/data/sqlite-streak-repository';
import { sqliteUnitOfWork } from '@/app/shared/data/sqlite/open-database';
import { type AppDeps, createServices } from '../services';
import { createTestDb } from './sqlite-test-db';

/** Mediodía en Lima del día indicado. */
export const limaNoon = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 17);
};

/** Las pruebas apartan el ahorro a mano, salvo que pidan otro plan. */
export const setupApp = ({ plan = { kind: 'MANUAL' } }: { plan?: SavingsPlan } = {}) => {
  const db = createTestDb();
  let now = limaNoon('2026-12-16');
  const reminders: Reminder[][] = [];
  const shared: { name: string; content: string }[] = [];
  const choices: ReminderChoices = { gastos: false, pagos: true, sueldo: true, resumen: false, detectados: true, respaldo: false };
  const lastBackup = new Map<number, number>();
  const phone = { session: null as number | null, available: true, granted: true, allowed: [] as readonly string[], active: [] as RawNotification[], detected: [] as number[], photoText: { width: 1, height: 1, lines: [] } as PhotoText };
  let picked: string | null = null;
  const attempts = new Map<string, number>();
  /** Fotos guardadas: nombre y contenido en base64. */
  const photos = new Map<string, string>();
  let photoId = 0;
  let up = 0;
  const deps: AppDeps = {
    clock: { now: () => now },
    uptime: () => up,
    hasher: {
      hash: async (p) => ({ hash: `h:${p}`, salt: 's', iterations: 1, algorithm: 'test' }),
      verify: async (p, c) => c.hash === `h:${p}`,
    },
    session: {
      load: async () => phone.session,
      save: async (id) => {
        phone.session = id;
      },
      clear: async () => {
        phone.session = null;
      },
    },
    currentUser: async () => phone.session,
    attempts: {
      load: async (u) => attempts.get(u) ?? 0,
      save: async (u, a) => void attempts.set(u, a),
      clear: async (u) => void attempts.delete(u),
    },
    widget: { show: () => undefined, clear: () => undefined },
    biometrics: { available: async () => true, confirm: async () => true },
    receipts: {
      pick: async () => {
        photos.set('escaneada.webp', '');
        return { name: 'escaneada.webp', readUri: 'escaneada.webp', release: () => undefined };
      },
      uri: (name) => name,
      read: async (name) => photos.get(name) ?? null,
      write: async (base64) => {
        const name = `foto-${(photoId += 1)}.jpg`;
        photos.set(name, base64);
        return name;
      },
      keepOnly: (used) => [...photos.keys()].forEach((name) => used.has(name) || photos.delete(name)),
    },
    profilePhotos: { pick: async () => null, uri: (name) => name, keepOnly: () => undefined },
    notifier: { granted: async () => true, onOpen: () => () => undefined, ensurePermission: async () => true, replaceAll: async (r) => void reminders.push(r), showDetected: async (n) => void phone.detected.push(n) },
    detections: sqliteDetectionRepository(db),
    reader: {
      available: () => phone.available,
      granted: () => phone.granted,
      openPermission: () => undefined,
      allow: (p) => {
        phone.allowed = p;
      },
      active: async () => phone.active,
    },
    hash: (text) => createHash('sha256').update(text).digest('hex'),
    textReader: { read: async () => phone.photoText },
    reminderChoices: () => choices,
    lastBackup: (id) => lastBackup.get(id),
    uow: sqliteUnitOfWork(db),
    users: sqliteUserRepository(db),
    profiles: sqliteProfileRepository(db),
    setup: sqliteSetupRepository(db),
    categories: sqliteCategoryRepository(db),
    movements: sqliteMovementRepository(db),
    ledger: sqliteLedgerRepository(db),
    savings: sqliteSavingsRepository(db),
    fixedPayments: sqliteFixedPaymentRepository(db),
    cards: sqliteCardRepository(db),
    debts: sqliteDebtRepository(db),
    accounts: sqliteAccountRepository(db),
    streaks: sqliteStreakRepository(db),
    goals: sqliteGoalRepository(db),
    backups: sqliteBackupRepository(db),
    files: {
      shareText: async (name, _mime, content) => void shared.push({ name, content }),
      sharePdf: async (name, content) => void shared.push({ name, content }),
      previewPdf: async () => undefined,
      pickText: async () => picked,
    },
    cipher: {
      encrypt: async (text, password) => ({ salt: 'AA==', iv: 'AA==', tag: btoa(password), data: Buffer.from(text).toString('base64') }),
      decrypt: async (s, password) => {
        if (atob(s.tag) !== password) throw new Error('clave');
        return Buffer.from(s.data, 'base64').toString();
      },
    },
  };
  const services = createServices(deps);
  const { completeSetup } = services.onboarding;
  services.onboarding.completeSetup = async (userId, draft) => services.budget.setSavingsPlan(userId, await completeSetup(userId, draft), plan);
  return {
    db,
    phone,
    choices,
    reminders,
    lastBackup,
    photos,
    shared,
    pick: (text: string | null) => {
      picked = text;
    },
    setDay: (date: string) => {
      now = limaNoon(date);
    },
    /** Pasa tiempo de verdad; `setDay` solo cambia la hora del teléfono. */
    advance: (ms: number) => {
      now += ms;
      up += ms;
    },
    /** Cierra la app a la fuerza y la abre otra vez: queda lo guardado, no lo que había en memoria. */
    reopen: () => createServices(deps),
    ...services,
  };
};

export const draftA: SetupDraft = {
  incomeType: 'FIJO',
  expenseStyle: 'FIJOS',
  fixedIncome: { amountCents: 300_000, frequency: 'MENSUAL', payDays: [30], nextPayDate: '2026-12-30' },
  fixedPayments: [
    { name: 'Alquiler', amountCents: 80_000, dueDay: 1, categoryName: 'Servicios', paidThisPeriod: true },
    { name: 'Luz', amountCents: 12_000, dueDay: 18, categoryName: 'Servicios', paidThisPeriod: false },
    { name: 'Internet', amountCents: 9_000, dueDay: 25, categoryName: 'Servicios', paidThisPeriod: false },
  ],
  cushionCents: 5_000,
  openingBalanceCents: 190_000,
  savings: { mode: 'PORCENTAJE', value: 1_000 },
};

export const expense = (amountCents: number, categoryId: number, date = '2026-12-16'): MovementDraft => ({
  type: 'GASTO',
  amountCents,
  date,
  categoryId,
  description: '',
  paymentMethod: 'EFECTIVO',
  necessity: 'NECESARIO',
  notes: '',
  fixedOccurrenceId: null,
});
