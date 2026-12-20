import { openDatabase, sqliteUnitOfWork } from '@/app/shared/data/sqlite/open-database';
import { argon2PasswordHasher } from '@/app/features/auth/data/argon2-password-hasher';
import { secureAttemptStore } from '@/app/features/auth/data/secure-attempt-store';
import { secureSessionStore } from '@/app/features/auth/data/secure-session-store';
import { sqliteUserRepository } from '@/app/features/auth/data/sqlite-user-repository';
import { sqliteLedgerRepository, sqliteSavingsRepository } from '@/app/features/budget/data/sqlite-budget-repositories';
import { sqliteProfileRepository } from '@/app/features/budget/data/sqlite-profile-repository';
import { sqliteCategoryRepository } from '@/app/features/categories/data/sqlite-category-repository';
import { sqliteFixedPaymentRepository } from '@/app/features/fixed-payments/data/sqlite-fixed-payment-repository';
import { seedMovements } from '@/app/features/movements/data/seed-movements';
import { sqliteMovementRepository } from '@/app/features/movements/data/sqlite-movement-repository';
import { expoNotifier } from '@/app/features/onboarding/data/expo-notifier';
import { sqliteSetupRepository } from '@/app/features/onboarding/data/sqlite-setup-repository';
import { sqliteGoalRepository } from '@/app/features/goals/data/sqlite-goal-repository';
import { sqliteStreakRepository } from '@/app/features/streaks/data/sqlite-streak-repository';
import { sqliteBackupRepository } from '@/app/features/backup/data/sqlite-backup-repository';
import { aesBackupCipher } from '@/app/features/backup/data/aes-backup-cipher';
import { expoFileSharer, purgeTempFiles } from '@/app/features/backup/data/expo-file-sharer';
import { usePrefs } from '@/app/shared/presentation/prefs';
import { createServices } from './services';

/** Raíz de composición: el único lugar que conoce las implementaciones concretas. */
export const createContainer = async () => {
  purgeTempFiles();
  const db = await openDatabase();
  const services = createServices({
    clock: { now: () => Date.now() },
    uptime: () => performance.now(),
    uow: sqliteUnitOfWork(db),
    hasher: argon2PasswordHasher,
    session: secureSessionStore,
    attempts: secureAttemptStore,
    notifier: expoNotifier,
    reminderChoices: () => usePrefs.getState().reminders,
    users: sqliteUserRepository(db),
    profiles: sqliteProfileRepository(db),
    setup: sqliteSetupRepository(db),
    categories: sqliteCategoryRepository(db),
    movements: sqliteMovementRepository(db),
    ledger: sqliteLedgerRepository(db),
    savings: sqliteSavingsRepository(db),
    fixedPayments: sqliteFixedPaymentRepository(db),
    streaks: sqliteStreakRepository(db),
    goals: sqliteGoalRepository(db),
    backups: sqliteBackupRepository(db),
    files: expoFileSharer(),
    cipher: aesBackupCipher,
  });
  return {
    ...services,
    dev: { seedMovements: (userId: number, before: string) => seedMovements(db, userId, before) },
  };
};

export type Container = Awaited<ReturnType<typeof createContainer>>;
