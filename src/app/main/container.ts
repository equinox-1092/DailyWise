import { sqliteUnitOfWork } from '@/app/shared/data/sqlite/open-database';
import { openDatabase } from '@/app/shared/data/sqlite/open-device-database';
import { androidNotificationReader, sha256 } from '@/app/features/detections/data/android-notification-reader';
import { sqliteDetectionRepository } from '@/app/features/detections/data/sqlite-detection-repository';
import { argon2PasswordHasher } from '@/app/features/auth/data/argon2-password-hasher';
import { sqliteAccountRepository } from '@/app/features/accounts/data/sqlite-account-repository';
import { expoProfilePhotoStore } from '@/app/features/auth/data/expo-profile-photo-store';
import { expoBiometrics } from '@/app/features/auth/data/expo-biometrics';
import { secureAttemptStore } from '@/app/features/auth/data/secure-attempt-store';
import { secureSessionStore } from '@/app/features/auth/data/secure-session-store';
import { sqliteUserRepository } from '@/app/features/auth/data/sqlite-user-repository';
import { sqliteLedgerRepository, sqliteSavingsRepository } from '@/app/features/budget/data/sqlite-budget-repositories';
import { sqliteProfileRepository } from '@/app/features/budget/data/sqlite-profile-repository';
import { sqliteCategoryRepository } from '@/app/features/categories/data/sqlite-category-repository';
import { androidDailyWidget } from '@/app/features/budget/data/android-daily-widget';
import { sqliteCardRepository } from '@/app/features/cards/data/sqlite-card-repository';
import { sqliteDebtRepository } from '@/app/features/debts/data/sqlite-debt-repository';
import { sqliteFixedPaymentRepository } from '@/app/features/fixed-payments/data/sqlite-fixed-payment-repository';
import { expoReceiptStore } from '@/app/features/movements/data/expo-receipt-store';
import { seedMovements } from '@/app/features/movements/data/seed-movements';
import { sqliteMovementRepository } from '@/app/features/movements/data/sqlite-movement-repository';
import { androidTextReader } from '@/app/features/scan/data/android-text-reader';
import { expoNotifier } from '@/app/features/onboarding/data/expo-notifier';
import { sqliteSetupRepository } from '@/app/features/onboarding/data/sqlite-setup-repository';
import { sqliteGoalRepository } from '@/app/features/goals/data/sqlite-goal-repository';
import { sqliteStreakRepository } from '@/app/features/streaks/data/sqlite-streak-repository';
import { sqliteBackupRepository } from '@/app/features/backup/data/sqlite-backup-repository';
import { aesBackupCipher } from '@/app/features/backup/data/aes-backup-cipher';
import { expoFileSharer, purgeTempFiles } from '@/app/features/backup/data/expo-file-sharer';
import { usePrefs } from '@/app/shared/presentation/prefs';
import { createServices } from './services';
import { useAppStore } from './session/app-store';

/** Raíz de composición: el único lugar que conoce las implementaciones concretas. */
const createContainer = async () => {
  purgeTempFiles();
  const db = await openDatabase();
  const services = createServices({
    clock: { now: () => Date.now() },
    uptime: () => performance.now(),
    uow: sqliteUnitOfWork(db),
    hasher: argon2PasswordHasher,
    session: secureSessionStore,
    currentUser: async () => useAppStore.getState().user?.id ?? secureSessionStore.load(),
    attempts: secureAttemptStore,
    biometrics: expoBiometrics,
    notifier: expoNotifier,
    reminderChoices: () => usePrefs.getState().reminders,
    lastBackup: (userId) => usePrefs.getState().lastBackup[userId],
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
    receipts: expoReceiptStore,
    profilePhotos: expoProfilePhotoStore,
    widget: androidDailyWidget,
    streaks: sqliteStreakRepository(db),
    goals: sqliteGoalRepository(db),
    backups: sqliteBackupRepository(db),
    files: expoFileSharer(),
    cipher: aesBackupCipher,
    detections: sqliteDetectionRepository(db),
    reader: androidNotificationReader,
    hash: sha256,
    textReader: androidTextReader,
  });
  return {
    ...services,
    dev: { seedMovements: (userId: number, before: string) => seedMovements(db, userId, before) },
  };
};

export type Container = Awaited<ReturnType<typeof createContainer>>;

let current: Promise<Container> | null = null;

/**
 * Uno por proceso: la app y la tarea de segundo plano corren en el mismo JavaScript y comparten la conexión y su turno
 * de transacciones. Si falla, el siguiente intento empieza de cero.
 */
export const getContainer = (): Promise<Container> =>
  (current ??= createContainer().catch((e: unknown) => {
    current = null;
    throw e;
  }));
