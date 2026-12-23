import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { makeDetections } from '@/app/features/detections/application/detections';
import type { DetectionRepository } from '@/app/features/detections/domain/detection-repository';
import type { NotificationReader } from '@/app/features/detections/domain/notification-reader';
import { makeAuth } from '@/app/features/auth/application/auth';
import type { AttemptStore, PasswordHasher, SessionStore } from '@/app/features/auth/application/ports';
import type { UserRepository } from '@/app/features/auth/domain/user-repository';
import { makeBudget } from '@/app/features/budget/application/budget';
import { makeSavings } from '@/app/features/budget/application/savings';
import type { LedgerRepository, ProfileRepository, SavingsRepository } from '@/app/features/budget/domain/repositories';
import { makeCategories } from '@/app/features/categories/application/categories';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import { makeFixedPayments } from '@/app/features/fixed-payments/application/fixed-payments';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';
import { makeMovements } from '@/app/features/movements/application/movements';
import type { MovementRepository } from '@/app/features/movements/domain/movement-repository';
import { makeInbox } from '@/app/features/onboarding/application/inbox';
import { makeOnboarding } from '@/app/features/onboarding/application/onboarding';
import type { Notifier, ReminderChoices } from '@/app/features/onboarding/application/ports';
import type { SetupRepository } from '@/app/features/onboarding/domain/setup-repository';
import { makeGoals } from '@/app/features/goals/application/goals';
import type { GoalRepository } from '@/app/features/goals/domain/goal-repository';
import { makeInsights } from '@/app/features/insights/application/insights';
import { makeBackup } from '@/app/features/backup/application/backup';
import type { BackupCipher, FileSharer } from '@/app/features/backup/application/ports';
import type { BackupRepository } from '@/app/features/backup/domain/backup-repository';
import { MIGRATIONS } from '@/app/shared/data/sqlite/migrations';
import { makeStreaks } from '@/app/features/streaks/application/streaks';
import type { StreakRepository } from '@/app/features/streaks/domain/streak-repository';

/** Todos los puertos. Cada contexto recibe solo los que declara en sus `*Deps`. */
export interface AppDeps {
  clock: Clock;
  uptime: () => number;
  uow: UnitOfWork;
  hasher: PasswordHasher;
  session: SessionStore;
  /** Usuario con la sesión abierta, también si eligió no mantenerla. */
  currentUser: () => Promise<number | null>;
  attempts: AttemptStore;
  notifier: Notifier;
  reminderChoices: () => ReminderChoices;
  lastBackup: (userId: number) => number | undefined;
  users: UserRepository;
  profiles: ProfileRepository;
  setup: SetupRepository;
  categories: CategoryRepository;
  movements: MovementRepository;
  ledger: LedgerRepository;
  savings: SavingsRepository;
  fixedPayments: FixedPaymentRepository;
  streaks: StreakRepository;
  goals: GoalRepository;
  backups: BackupRepository;
  files: FileSharer;
  cipher: BackupCipher;
  detections: DetectionRepository;
  reader: NotificationReader;
  hash: (text: string) => string;
}

export const createServices = (deps: AppDeps) => {
  const budget = makeBudget(deps);
  const savings = makeSavings(deps);
  const movements = makeMovements(deps);
  const detections = makeDetections({ ...deps, addMovement: movements.add, removeMovement: movements.remove });
  const onboarding = makeOnboarding({ ...deps, noSpendDays: deps.streaks.confirmationsBetween });
  return {
    auth: makeAuth({ ...deps, clearUserData: deps.backups.clear }),
    onboarding,
    inbox: makeInbox({
      ...deps,
      remindersFrom: onboarding.remindersFrom,
      pendingSalary: budget.pendingSalary,
      detected: detections.notices,
    }),
    budget,
    movements,
    detections,
    categoryCatalog: makeCategories(deps),
    fixedPayments: makeFixedPayments(deps),
    savings,
    // Rachas y metas usan el presupuesto y el saldo de budget a través de funciones, no de sus repositorios.
    streaks: makeStreaks({ ...deps, budgetFor: budget.budgetFor }),
    insights: makeInsights(deps),
    goals: makeGoals({ ...deps, spendable: savings.spendable }),
    backup: makeBackup({ ...deps, schemaVersion: MIGRATIONS.length }),
    notifier: deps.notifier,
    currentUser: deps.currentUser,
  };
};
