import type { Clock, UnitOfWork } from '@/app/shared/application/ports';
import { makeDetections } from '@/app/features/detections/application/detections';
import type { DetectionRepository } from '@/app/features/detections/domain/detection-repository';
import type { NotificationReader } from '@/app/features/detections/domain/notification-reader';
import { makeAuth } from '@/app/features/auth/application/auth';
import type { AttemptStore, Biometrics, PasswordHasher, ProfilePhotoStore, SessionStore } from '@/app/features/auth/application/ports';
import type { UserRepository } from '@/app/features/auth/domain/user-repository';
import { makeAccounts } from '@/app/features/accounts/application/accounts';
import type { AccountRepository } from '@/app/features/accounts/domain/account-repository';
import type { FinancialProfile } from '@/app/features/budget/domain/financial-profile';
import { makeBudget } from '@/app/features/budget/application/budget';
import { makeSavings } from '@/app/features/budget/application/savings';
import type { LedgerRepository, ProfileRepository, SavingsRepository } from '@/app/features/budget/domain/repositories';
import { makeCategories } from '@/app/features/categories/application/categories';
import type { CategoryRepository } from '@/app/features/categories/domain/category-repository';
import { makeCards } from '@/app/features/cards/application/cards';
import type { CardRepository } from '@/app/features/cards/domain/card-repository';
import { makeDebts } from '@/app/features/debts/application/debts';
import type { DebtRepository } from '@/app/features/debts/domain/debt-repository';
import { makeFixedPayments } from '@/app/features/fixed-payments/application/fixed-payments';
import type { FixedPaymentRepository } from '@/app/features/fixed-payments/domain/fixed-payment-repository';
import { makeMovements } from '@/app/features/movements/application/movements';
import type { DailyWidget } from '@/app/features/budget/application/ports';
import type { ReceiptStore } from '@/app/features/movements/application/ports';
import type { MovementRepository } from '@/app/features/movements/domain/movement-repository';
import { makeInbox } from '@/app/features/onboarding/application/inbox';
import { makeOnboarding } from '@/app/features/onboarding/application/onboarding';
import type { Notifier, ReminderChoices } from '@/app/features/onboarding/application/ports';
import type { SetupRepository } from '@/app/features/onboarding/domain/setup-repository';
import { makeScan } from '@/app/features/scan/application/scan';
import type { TextReader } from '@/app/features/scan/domain/text-reader';
import { makeGoals } from '@/app/features/goals/application/goals';
import type { GoalRepository } from '@/app/features/goals/domain/goal-repository';
import { makeInsights } from '@/app/features/insights/application/insights';
import { makeBackup } from '@/app/features/backup/application/backup';
import type { BackupCipher, FileSharer } from '@/app/features/backup/application/ports';
import type { BackupRepository } from '@/app/features/backup/domain/backup-repository';
import { addDays, limaToday, type LocalDate, monthOf } from '@/app/shared/domain/calendar';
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
  biometrics: Biometrics;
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
  cards: CardRepository;
  debts: DebtRepository;
  accounts: AccountRepository;
  receipts: ReceiptStore;
  profilePhotos: ProfilePhotoStore;
  widget: DailyWidget;
  streaks: StreakRepository;
  goals: GoalRepository;
  backups: BackupRepository;
  files: FileSharer;
  cipher: BackupCipher;
  detections: DetectionRepository;
  reader: NotificationReader;
  hash: (text: string) => string;
  textReader: TextReader;
}

export const createServices = (deps: AppDeps) => {
  const cards = makeCards(deps);
  const debts = makeDebts(deps);
  const duesBefore = async (userId: number, until: LocalDate, before: LocalDate, without?: LocalDate) =>
    (await Promise.all([cards.dues(userId, until, before, without), debts.dues(userId, until, before)])).flat().sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  /** Con todo lo registrado hasta hoy. */
  const dues = (userId: number, until: LocalDate) => duesBefore(userId, until, addDays(limaToday(deps.clock.now()), 1));
  const budget = makeBudget({
    ...deps,
    // Lo que me deben no se reserva ni se cuenta: puede no llegar.
    owed: async (userId, until, before, without) => (await duesBefore(userId, until, before, without)).filter((d) => d.kind !== 'ME_DEBEN'),
    categoryLimit: async (userId, categoryId) => (await deps.categories.list(userId, true)).find((c) => c.id === categoryId)?.monthlyBudgetCents ?? 0,
  });
  const savings = makeSavings(deps);
  /** Aparta solo lo que toca hoy, sin dejar sin dinero a los pagos reservados. Devuelve cuánto. */
  const autoSave = async (userId: number, income?: { id: number; accountId: number | null }): Promise<number> => {
    const { profile } = await deps.profiles.get(userId);
    if (!profile || profile.savingsPlan?.kind === 'MANUAL') return 0;
    return savings.setAsideAuto(userId, profile, (await budget.savingsStatus(userId, profile, budget.today())).pendingNowCents, income);
  };
  const movements = makeMovements({ ...deps, saveFrom: autoSave, giveBack: savings.giveBack });
  const editProfile = async (userId: number, change: (p: FinancialProfile) => FinancialProfile) => {
    const { profile } = await deps.profiles.get(userId);
    if (profile) await deps.profiles.save(userId, change(profile));
  };
  const detections = makeDetections({ ...deps, addMovement: movements.add, removeMovement: movements.remove, cardFor: movements.cardFor });
  const onboarding = makeOnboarding({ ...deps, noSpendDays: deps.streaks.confirmationsBetween, rememberGoal: budget.rememberGoal, dues });
  const auth = makeAuth({ ...deps, clearUserData: deps.backups.clear });
  return {
    auth: {
      ...auth,
      async deleteAccount(userId: number): Promise<void> {
        await auth.deleteAccount(userId);
        await movements.sweepReceipts(0); // sus fotos se borran ya, no la próxima vez que se abra la app
      },
    },
    biometrics: deps.biometrics,
    accounts: makeAccounts({
      ...deps,
      async money(userId) {
        const { profile } = await deps.profiles.get(userId);
        if (!profile) return { totalCents: 0, since: limaToday(deps.clock.now()), mainName: null };
        const net = await deps.ledger.netBetween(userId, profile.openingDate, addDays(budget.today(), 1));
        return { totalCents: profile.openingBalanceCents + net, since: profile.openingDate, mainName: profile.mainAccountName ?? null };
      },
      addToOpening: (userId, cents) => editProfile(userId, (p) => ({ ...p, openingBalanceCents: p.openingBalanceCents + cents })),
      renameMain: (userId, name) => editProfile(userId, (p) => ({ ...p, mainAccountName: name })),
    }),
    cards,
    debts,
    dues,
    receipts: deps.receipts,
    profilePhotos: deps.profilePhotos,
    widget: deps.widget,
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
    scan: makeScan({ ...deps, reader: deps.textReader, defaults: movements.defaults, cardFor: movements.cardFor }),
    categoryCatalog: makeCategories({
      ...deps,
      budgetMoney: async (userId) => {
        const { profile } = await deps.profiles.get(userId);
        if (!profile) return null;
        const [{ maxCents }, { byCategory }] = await Promise.all([budget.assignable(userId, profile), movements.monthTotals(userId, monthOf(budget.today()))]);
        return { maxCents, byCategory };
      },
    }),
    fixedPayments: makeFixedPayments(deps),
    savings: { ...savings, autoSave },
    // Rachas y metas usan el presupuesto y el saldo de budget a través de funciones, no de sus repositorios.
    streaks: makeStreaks({ ...deps, budgetFor: budget.budgetFor, savingsMonth: budget.savingsMonth }),
    insights: makeInsights(deps),
    goals: makeGoals({ ...deps, spendable: savings.spendable }),
    backup: makeBackup({ ...deps, schemaVersion: MIGRATIONS.length, sweepReceipts: () => movements.sweepReceipts(0) }),
    notifier: deps.notifier,
    currentUser: deps.currentUser,
  };
};
